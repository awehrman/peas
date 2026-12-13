import { writeProcessedLines } from "./ontology/backfill.js";
import { upsertDiscoveries } from "./ontology/discoveries.js";
import { OntologyError } from "./ontology/helpers.js";
import { loadResolverContext } from "./ontology/resolver-context.js";
import { getCurrentRevision } from "./ontology/revision.js";

import {
  PARSER_VERSION,
  processIngredientLine,
  segmentContent,
  splitStoredContent,
} from "@peas/parser/v2";
import type { ParseStatus } from "@prisma/client";

import { prisma } from "../client.js";
import {
  computeContentHash,
  computeRawHtmlHash,
} from "../import-integrity/content-hash.js";

export interface FiledIngredientLine {
  blockIndex: number;
  lineIndex: number;
  text: string;
  contentIndex: number;
}

export interface FiledInstructionLine {
  lineIndex: number;
  text: string;
  contentIndex: number;
}

/**
 * Files stored note content (`Note.html`) into ingredient and instruction lines with the same rules as import.
 *
 * @example
 * fileStoredNoteContent("2 eggs\n1 cup milk\n\nWhisk everything together.")
 * // { ingredients: [{ blockIndex: 0, lineIndex: 0, text: "2 eggs", contentIndex: 0 }, ...], instructions: [...] }
 */
export function fileStoredNoteContent(content: string): {
  ingredients: FiledIngredientLine[];
  instructions: FiledInstructionLine[];
} {
  const blocks = segmentContent(splitStoredContent(content));
  const ingredients: FiledIngredientLine[] = [];
  const instructions: FiledInstructionLine[] = [];
  for (const block of blocks) {
    if (block.assigned === "INGREDIENT") {
      ingredients.push({
        blockIndex: block.blockIndex,
        lineIndex: block.lineIndex,
        text: block.text,
        contentIndex: block.contentIndex,
      });
    } else {
      instructions.push({
        lineIndex: block.lineIndex,
        text: block.text,
        contentIndex: block.contentIndex,
      });
    }
  }
  return { ingredients, instructions };
}

function parseStatusFor(status: string): ParseStatus {
  return status === "PARSED" ? "COMPLETED_SUCCESSFULLY" : "COMPLETED_WITH_ERROR";
}

/**
 * Replaces a note's ingredient and instruction lines from the stored content string (`Note.html`), files lines with the same rules as import (`segmentContent`), and reparses every ingredient line with the current parser.
 *
 * @example
 * await updateNoteContent(noteId, "2 eggs\n1 cup milk\n\nWhisk everything together.")
 */
export async function updateNoteContent(
  noteId: string,
  content: string
): Promise<{ noteId: string; parserVersion: string; lineCount: number }> {
  const note = await prisma.note.findUnique({
    where: { id: noteId },
    select: { id: true, title: true },
  });
  if (!note) throw new OntologyError("That note was not found");

  const html = content;
  const { ingredients, instructions } = fileStoredNoteContent(html);
  const context = await loadResolverContext();

  const lineCount = await prisma.$transaction(
    async (tx) => {
      await tx.note.update({
        where: { id: noteId },
        data: {
          html,
          totalIngredientLines: ingredients.length,
          totalInstructionLines: instructions.length,
          parsingErrorCount: 0,
          rawHtmlHash: computeRawHtmlHash(html),
          contentHash: computeContentHash({
            title: note.title,
            ingredientLines: ingredients.map((line) => line.text),
            instructionLines: instructions.map((line) => line.text),
          }),
          parsedIngredientLines: { deleteMany: {} },
          parsedInstructionLines: { deleteMany: {} },
        },
      });

      const createdIngredients: { id: string; reference: string }[] = [];
      for (const line of ingredients) {
        const created = await tx.parsedIngredientLine.create({
          data: {
            noteId,
            blockIndex: line.blockIndex,
            lineIndex: line.lineIndex,
            reference: line.text,
            contentIndex: line.contentIndex,
            parseStatus: "AWAITING_PARSING",
            isActive: true,
            lineKind: "INGREDIENT",
          },
          select: { id: true, reference: true },
        });
        createdIngredients.push(created);
      }

      for (const line of instructions) {
        await tx.parsedInstructionLine.create({
          data: {
            noteId,
            lineIndex: line.lineIndex,
            originalText: line.text,
            contentIndex: line.contentIndex,
            parseStatus: "COMPLETED_SUCCESSFULLY",
            isActive: true,
            lineKind: "INSTRUCTION",
          },
        });
      }

      let errorCount = 0;
      for (const line of createdIngredients) {
        const result = processIngredientLine(line.reference, context);
        const parseStatus = parseStatusFor(result.line.status);
        if (parseStatus === "COMPLETED_WITH_ERROR") errorCount += 1;
        await tx.parsedIngredientLine.update({
          where: { id: line.id },
          data: {
            parseStatus,
            parserVersion: result.line.parserVersion,
            parsedAt: new Date(),
          },
        });
        await writeProcessedLines(
          tx,
          [
            {
              line: { id: line.id, reference: line.reference, noteId },
              result,
            },
          ],
          context
        );
      }

      await tx.note.update({
        where: { id: noteId },
        data: { parsingErrorCount: errorCount },
      });

      return createdIngredients.length;
    },
    { timeout: 120_000, maxWait: 10_000 }
  );

  return { noteId, parserVersion: PARSER_VERSION, lineCount };
}

/**
 * Reparses every active ingredient line on a note with the running parser version.
 *
 * @example
 * await reparseNote(noteId) // { noteId, parserVersion: "2.3.0", lineCount: 12 }
 */
export async function reparseNote(
  noteId: string
): Promise<{ noteId: string; parserVersion: string; lineCount: number }> {
  const note = await prisma.note.findUnique({
    where: { id: noteId },
    select: { id: true },
  });
  if (!note) throw new OntologyError("That note was not found");

  const lines = await prisma.parsedIngredientLine.findMany({
    where: { noteId, isActive: true, lineKind: "INGREDIENT" },
    select: { id: true, reference: true, noteId: true },
    orderBy: [{ blockIndex: "asc" }, { lineIndex: "asc" }],
  });
  if (lines.length === 0)
    return { noteId, parserVersion: PARSER_VERSION, lineCount: 0 };

  const context = await loadResolverContext();
  await prisma.$transaction(
    async (tx) => {
      let errorCount = 0;
      for (const line of lines) {
        const result = processIngredientLine(line.reference, context);
        const parseStatus = parseStatusFor(result.line.status);
        if (parseStatus === "COMPLETED_WITH_ERROR") errorCount += 1;
        await tx.parsedIngredientLine.update({
          where: { id: line.id },
          data: {
            parseStatus,
            parserVersion: result.line.parserVersion,
            parsedAt: new Date(),
          },
        });
        await writeProcessedLines(
          tx,
          [{ line, result }],
          context
        );
      }
      await tx.note.update({
        where: { id: noteId },
        data: { parsingErrorCount: errorCount },
      });
    },
    { timeout: 120_000, maxWait: 10_000 }
  );

  return { noteId, parserVersion: PARSER_VERSION, lineCount: lines.length };
}

/**
 * Opens (or reuses) a GRAMMAR_REVIEW discovery for an ingredient line so the note page can deep-link to `/teach/{id}`.
 *
 * @example
 * await ensureGrammarReviewForLine(lineId) // { discoveryId: "0193..." }
 */
export async function ensureGrammarReviewForLine(
  lineId: string
): Promise<{ discoveryId: string; noteId: string }> {
  const line = await prisma.parsedIngredientLine.findUnique({
    where: { id: lineId },
    select: {
      id: true,
      reference: true,
      noteId: true,
      mentions: {
        select: {
          id: true,
          spanStart: true,
          spanEnd: true,
        },
      },
    },
  });
  if (!line || !line.noteId)
    throw new OntologyError("That ingredient line was not found");

  const revision = await getCurrentRevision();
  const key = `line:${line.id}`;
  const ids = await prisma.$transaction((tx) =>
    upsertDiscoveries(
      tx,
      [
        {
          key,
          payload: {
            type: "GRAMMAR_REVIEW",
            phrase: line.reference,
            example: line.reference,
          },
          evidence: line.mentions.map((mention) => ({
            mentionId: mention.id,
            noteId: line.noteId,
            spanStart: mention.spanStart,
            spanEnd: mention.spanEnd,
          })),
        },
      ],
      revision
    )
  );
  const discoveryId = ids[0];
  if (!discoveryId)
    throw new OntologyError("Could not open a grammar review for that line");
  return { discoveryId, noteId: line.noteId };
}

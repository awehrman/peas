import { createConcept } from "./ontology/concepts.js";
import { OntologyError } from "./ontology/helpers.js";
import { createLexiconEntries } from "./ontology/lexicon.js";
import { bumpRevision } from "./ontology/revision.js";

import { prisma } from "../client.js";

/**
 * Strips a structure heading into a composed-food name.
 *
 * @example
 * suggestedComponentName("For the Cumberland sauce:") // "Cumberland sauce"
 * suggestedComponentName("Garnish") // "Garnish"
 */
export function suggestedComponentName(headingText: string): string {
  return headingText
    .trim()
    .replace(/^for\s+(?:the\s+)?/iu, "")
    .replace(/[:.\-–—]+\s*$/u, "")
    .trim();
}

export interface NoteComponentRecord {
  id: string;
  noteId: string;
  blockIndex: number;
  headingLineId: string | null;
  headingText: string | null;
  conceptId: string;
  conceptName: string;
  recipeId: string | null;
  recipeTitle: string | null;
  noteTitle: string | null;
}

export interface MarkNoteComponentInput {
  noteId: string;
  blockIndex: number;
  /** Existing food to link; mutually exclusive with `name` when both would create. */
  conceptId?: string | null;
  /** Create or find by canonical name when conceptId is omitted. */
  name?: string | null;
  /** When true and the note has a recipe, set FoodConcept.composedRecipeId. */
  linkRecipe?: boolean;
}

function toRecord(row: {
  id: string;
  noteId: string;
  blockIndex: number;
  headingLineId: string | null;
  headingLine: { reference: string } | null;
  concept: { id: string; canonicalName: string };
  note: {
    title: string | null;
    recipe: { id: string; title: string } | null;
  };
}): NoteComponentRecord {
  return {
    id: row.id,
    noteId: row.noteId,
    blockIndex: row.blockIndex,
    headingLineId: row.headingLineId,
    headingText: row.headingLine?.reference ?? null,
    conceptId: row.concept.id,
    conceptName: row.concept.canonicalName,
    recipeId: row.note.recipe?.id ?? null,
    recipeTitle: row.note.recipe?.title ?? null,
    noteTitle: row.note.title,
  };
}

const componentInclude = {
  headingLine: { select: { reference: true } },
  concept: { select: { id: true, canonicalName: true } },
  note: {
    select: {
      title: true,
      recipe: { select: { id: true, title: true } },
    },
  },
} as const;

/**
 * Components defined on a note, by block index.
 *
 * @example
 * await listNoteComponents(noteId) // [{ blockIndex: 1, conceptName: "cumberland sauce", ... }]
 */
export async function listNoteComponents(
  noteId: string
): Promise<NoteComponentRecord[]> {
  const rows = await prisma.noteComponent.findMany({
    where: { noteId },
    include: componentInclude,
    orderBy: { blockIndex: "asc" },
  });
  return rows.map(toRecord);
}

/**
 * Notes/recipes that define this composed food via a NoteComponent.
 *
 * @example
 * await listConceptDefinitions(conceptId) // [{ noteId, noteTitle, recipeId, recipeTitle, blockIndex }]
 */
export async function listConceptDefinitions(conceptId: string): Promise<
  NoteComponentRecord[]
> {
  const rows = await prisma.noteComponent.findMany({
    where: { conceptId },
    include: componentInclude,
    orderBy: [{ note: { title: "asc" } }, { blockIndex: "asc" }],
  });
  return rows.map(toRecord);
}

/**
 * Marks an ingredient block as the definition of a composed food. Creates the
 * food when only a name is given; sets isComposed; optionally links the note's recipe.
 *
 * @example
 * await markNoteComponent({ noteId, blockIndex: 1, name: "Cumberland sauce", linkRecipe: true })
 */
export async function markNoteComponent(
  input: MarkNoteComponentInput
): Promise<NoteComponentRecord> {
  const noteId = input.noteId.trim();
  const blockIndex = input.blockIndex;
  if (!Number.isInteger(blockIndex) || blockIndex < 0)
    throw new OntologyError("blockIndex must be a non-negative integer");

  const note = await prisma.note.findUnique({
    where: { id: noteId },
    select: {
      id: true,
      title: true,
      recipe: { select: { id: true, title: true } },
      parsedIngredientLines: {
        where: { blockIndex },
        orderBy: { lineIndex: "asc" },
        select: { id: true, lineKind: true, reference: true },
      },
    },
  });
  if (!note) throw new OntologyError("Unknown note");
  if (note.parsedIngredientLines.length === 0)
    throw new OntologyError(`Note has no ingredient lines in block ${blockIndex}`);

  const heading = note.parsedIngredientLines.find(
    (line) => line.lineKind === "SECTION_HEADING"
  );
  const nameFromHeading = heading
    ? suggestedComponentName(heading.reference)
    : "";
  const requestedName = (input.name ?? "").trim() || nameFromHeading;
  const conceptIdInput = input.conceptId?.trim() || null;

  if (!conceptIdInput && !requestedName)
    throw new OntologyError(
      "Provide a composed food name, or a heading that suggests one"
    );

  return prisma.$transaction(
    async (tx) => {
      let conceptId = conceptIdInput;

      if (conceptId) {
        const existing = await tx.foodConcept.findFirst({
          where: { id: conceptId, status: { not: "DEPRECATED" } },
          select: { id: true, isComposed: true, composedRecipeId: true },
        });
        if (!existing) throw new OntologyError("Unknown food concept");
        if (
          !existing.isComposed ||
          (input.linkRecipe && note.recipe && !existing.composedRecipeId)
        ) {
          await tx.foodConcept.update({
            where: { id: existing.id },
            data: {
              isComposed: true,
              ...(input.linkRecipe && note.recipe
                ? { composedRecipeId: note.recipe.id }
                : {}),
            },
          });
        }
      } else {
        const canonicalName = requestedName.toLowerCase();
        const found = await tx.foodConcept.findFirst({
          where: {
            canonicalName: { equals: canonicalName, mode: "insensitive" },
            status: { not: "DEPRECATED" },
          },
          select: { id: true, isComposed: true, composedRecipeId: true },
        });
        if (found) {
          conceptId = found.id;
          if (
            !found.isComposed ||
            (input.linkRecipe && note.recipe && !found.composedRecipeId)
          ) {
            await tx.foodConcept.update({
              where: { id: found.id },
              data: {
                isComposed: true,
                ...(input.linkRecipe && note.recipe
                  ? { composedRecipeId: note.recipe.id }
                  : {}),
              },
            });
          }
        } else {
          const created = await createConcept(tx, {
            canonicalName,
            status: "PROPOSED",
            isComposed: true,
            composedRecipeId:
              input.linkRecipe && note.recipe ? note.recipe.id : null,
          });
          conceptId = created.id;
          const revision = await bumpRevision(
            tx,
            `note-component:${noteId}:${blockIndex}`
          );
          await createLexiconEntries(
            tx,
            [
              {
                text: canonicalName,
                kind: "CANONICAL",
                role: "FOOD",
                conceptId,
                status: "ACTIVE",
              },
            ],
            revision
          );
        }
      }

      if (!conceptId) throw new OntologyError("Could not resolve composed food");

      const row = await tx.noteComponent.upsert({
        where: {
          noteId_blockIndex: { noteId, blockIndex },
        },
        create: {
          noteId,
          blockIndex,
          headingLineId: heading?.id ?? null,
          conceptId,
        },
        update: {
          headingLineId: heading?.id ?? null,
          conceptId,
        },
        include: componentInclude,
      });

      return toRecord(row);
    },
    { timeout: 30_000, maxWait: 10_000 }
  );
}

/**
 * Removes the composed-block mark. Does not delete or un-compose the food.
 *
 * @example
 * await unmarkNoteComponent(componentId)
 */
export async function unmarkNoteComponent(
  componentId: string
): Promise<{ id: string; noteId: string; conceptId: string }> {
  const existing = await prisma.noteComponent.findUnique({
    where: { id: componentId },
    select: { id: true, noteId: true, conceptId: true },
  });
  if (!existing) throw new OntologyError("Unknown note component");
  await prisma.noteComponent.delete({ where: { id: componentId } });
  return existing;
}

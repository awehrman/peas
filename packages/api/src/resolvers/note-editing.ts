import { toFailurePayload } from "./payload";
import { requireCurator } from "./teach";
import { idSchema } from "./validation";

import {
  ensureGrammarReviewForLine,
  reparseNote,
  updateNoteContent,
} from "@peas/database";

import { type InvalidationDomain, createMutationEffect } from "../effects";
import type { MutationResolvers } from "../generated/resolvers-types";

const NOTE_EDIT_DOMAINS: InvalidationDomain[] = [
  "NOTE_DETAIL",
  "RECIPE_DETAIL",
  "MENTIONS",
  "CONCEPT_DETAIL",
  "CATEGORIES",
  "DASHBOARD_STATS",
  "CORPUS_HEALTH",
  "STRUCTURE_REVIEW",
];

function noteEditEffect(noteId: string) {
  return createMutationEffect({
    changed: [{ typename: "Note", id: noteId }],
    invalidatedDomains: NOTE_EDIT_DOMAINS,
  });
}

export const NoteEditingMutation: Pick<
  MutationResolvers,
  "updateNoteContent" | "reparseNote" | "ensureGrammarReviewForLine"
> = {
  updateNoteContent: async (_parent, { noteId, content }, context) => {
    requireCurator(context);
    try {
      const result = await updateNoteContent(idSchema.parse(noteId), content);
      return {
        __typename: "NoteEditPayload",
        success: true,
        message: `Saved and reparsed ${result.lineCount} ingredient ${
          result.lineCount === 1 ? "line" : "lines"
        } with parser ${result.parserVersion}`,
        parserVersion: result.parserVersion,
        lineCount: result.lineCount,
        effect: noteEditEffect(result.noteId),
      };
    } catch (error) {
      return {
        __typename: "NoteEditPayload",
        ...toFailurePayload(error),
        parserVersion: null,
        lineCount: null,
      };
    }
  },

  reparseNote: async (_parent, { noteId }, context) => {
    requireCurator(context);
    try {
      const result = await reparseNote(idSchema.parse(noteId));
      return {
        __typename: "NoteEditPayload",
        success: true,
        message:
          result.lineCount === 0
            ? "No ingredient lines to reparse"
            : `Reparsed ${result.lineCount} ingredient ${
                result.lineCount === 1 ? "line" : "lines"
              } with parser ${result.parserVersion}`,
        parserVersion: result.parserVersion,
        lineCount: result.lineCount,
        effect: noteEditEffect(result.noteId),
      };
    } catch (error) {
      return {
        __typename: "NoteEditPayload",
        ...toFailurePayload(error),
        parserVersion: null,
        lineCount: null,
      };
    }
  },

  ensureGrammarReviewForLine: async (_parent, { lineId }, context) => {
    requireCurator(context);
    try {
      const result = await ensureGrammarReviewForLine(idSchema.parse(lineId));
      return {
        __typename: "EnsureGrammarReviewPayload",
        success: true,
        message: "Opened in Teach → Grammar review",
        discoveryId: result.discoveryId,
        effect: createMutationEffect({
          changed: [
            { typename: "Note", id: result.noteId },
            { typename: "Discovery", id: result.discoveryId },
          ],
          invalidatedDomains: ["NOTE_DETAIL", "CORPUS_HEALTH"],
        }),
      };
    } catch (error) {
      return {
        __typename: "EnsureGrammarReviewPayload",
        ...toFailurePayload(error),
        discoveryId: null,
      };
    }
  },
};

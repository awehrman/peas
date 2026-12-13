import { toFailurePayload } from "./payload";
import { requireCurator } from "./teach";
import { idSchema, optionalText } from "./validation";

import {
  markNoteComponent,
  unmarkNoteComponent,
} from "@peas/database";
import { z } from "zod";

import { type InvalidationDomain, createMutationEffect } from "../effects";
import type { MutationResolvers } from "../generated/resolvers-types";

const NOTE_COMPONENT_DOMAINS: InvalidationDomain[] = [
  "NOTE_DETAIL",
  "RECIPE_DETAIL",
  "CONCEPTS",
  "CONCEPT_DETAIL",
];

const markInputSchema = z.object({
  noteId: idSchema,
  blockIndex: z.number().int().min(0),
  conceptId: idSchema.nullish(),
  name: optionalText(200),
  linkRecipe: z.boolean().optional(),
});

function componentEffect(noteId: string, conceptId: string) {
  return createMutationEffect({
    changed: [
      { typename: "Note", id: noteId },
      { typename: "Ingredient", id: conceptId },
      { typename: "Concept", id: conceptId },
    ],
    invalidatedDomains: NOTE_COMPONENT_DOMAINS,
  });
}

export const NoteComponentMutation: Pick<
  MutationResolvers,
  "markNoteComponent" | "unmarkNoteComponent"
> = {
  markNoteComponent: async (_parent, { input }, context) => {
    requireCurator(context);
    try {
      const data = markInputSchema.parse(input);
      const component = await markNoteComponent({
        noteId: data.noteId,
        blockIndex: data.blockIndex,
        conceptId: data.conceptId ?? null,
        name: data.name ?? null,
        linkRecipe: data.linkRecipe ?? false,
      });
      return {
        __typename: "MarkNoteComponentPayload",
        success: true,
        message: `Marked block as ${component.conceptName}`,
        component: {
          __typename: "NoteComponent",
          id: component.id,
          blockIndex: component.blockIndex,
          headingLineId: component.headingLineId,
          headingText: component.headingText,
          conceptId: component.conceptId,
          conceptName: component.conceptName,
        },
        effect: componentEffect(component.noteId, component.conceptId),
      };
    } catch (error) {
      return {
        __typename: "MarkNoteComponentPayload",
        ...toFailurePayload(error),
        component: null,
      };
    }
  },

  unmarkNoteComponent: async (_parent, { id }, context) => {
    requireCurator(context);
    try {
      const removed = await unmarkNoteComponent(idSchema.parse(id));
      return {
        __typename: "UnmarkNoteComponentPayload",
        success: true,
        message: "Removed composed-block mark",
        noteId: removed.noteId,
        effect: componentEffect(removed.noteId, removed.conceptId),
      };
    } catch (error) {
      return {
        __typename: "UnmarkNoteComponentPayload",
        ...toFailurePayload(error),
        noteId: null,
      };
    }
  },
};

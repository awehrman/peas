import { failure, toFailurePayload } from "./payload";
import { requireCurator } from "./teach";

import {
  OntologyError,
  listMeasureUnits,
  reprocessAffectedPhrases,
  retireMeasureUnit,
  upsertMeasureUnit,
} from "@peas/database";
import { z } from "zod";

import { KNOWLEDGE_DOMAINS, createMutationEffect } from "../effects";
import type {
  MutationResolvers,
  QueryResolvers,
} from "../generated/resolvers-types";
import {
  notifyLexiconRevision,
  requestBackgroundReinterpret,
} from "../queue-client";

const REPROCESS_LIMIT = 1000;

const UNIT_DIMENSIONS = [
  "MASS",
  "VOLUME",
  "COUNT",
  "PACKAGE",
  "LENGTH",
] as const;

const upsertUnitInputSchema = z.object({
  id: z.string().min(1).max(64),
  dimension: z.enum(UNIT_DIMENSIONS),
  display: z.string().max(64).nullish(),
  aliases: z.array(z.string().min(1).max(64)).min(1).max(64),
  caseSensitiveAliases: z.array(z.string().min(1).max(64)).max(32).optional(),
  abbreviations: z.array(z.string().min(1).max(64)).max(32).optional(),
});

function unitMessage(
  action: "saved" | "retired",
  linesReprocessed: number,
  needsBackground: boolean
): string {
  if (needsBackground)
    return `Unit ${action}; many lines need reparse — queued in the background`;
  if (linesReprocessed === 0) return `Unit ${action}`;
  return `Unit ${action}; reparsed ${linesReprocessed} line${
    linesReprocessed === 1 ? "" : "s"
  }`;
}

async function followUpUnitChange(
  revision: number,
  changedAliases: readonly string[],
  userId: string
): Promise<{
  linesReprocessed: number;
  needsBackgroundReinterpret: boolean;
  reprocessingJobId: string | null;
}> {
  void notifyLexiconRevision(revision, userId);
  if (changedAliases.length === 0)
    return {
      linesReprocessed: 0,
      needsBackgroundReinterpret: false,
      reprocessingJobId: null,
    };

  const reprocessed = await reprocessAffectedPhrases(changedAliases, {
    limit: REPROCESS_LIMIT,
  });
  const reprocessingJobId = reprocessed.needsBackgroundReinterpret
    ? await requestBackgroundReinterpret(
        revision,
        { phrases: reprocessed.scope.phrases, conceptIds: [] },
        userId
      ).catch(() => null)
    : null;
  return {
    linesReprocessed: reprocessed.linesReprocessed,
    needsBackgroundReinterpret: reprocessed.needsBackgroundReinterpret,
    reprocessingJobId,
  };
}

export const MeasureUnitsQuery: Pick<QueryResolvers, "measureUnits"> = {
  measureUnits: async (_parent, { includeDeprecated }, context) => {
    requireCurator(context);
    return listMeasureUnits({
      includeDeprecated: includeDeprecated ?? false,
    });
  },
};

export const MeasureUnitsMutation: Pick<
  MutationResolvers,
  "upsertUnit" | "retireUnit"
> = {
  upsertUnit: async (_parent, { input }, context) => {
    const viewer = requireCurator(context);
    try {
      const parsed = upsertUnitInputSchema.parse(input);
      const { unit, revision, changedAliases } = await upsertMeasureUnit({
        id: parsed.id,
        dimension: parsed.dimension,
        display: parsed.display ?? null,
        aliases: parsed.aliases,
        caseSensitiveAliases: parsed.caseSensitiveAliases,
        abbreviations: parsed.abbreviations,
      });
      const followUp = await followUpUnitChange(
        revision,
        changedAliases,
        viewer.id
      );
      return {
        __typename: "UpsertUnitPayload",
        success: true,
        message: unitMessage(
          "saved",
          followUp.linesReprocessed,
          followUp.needsBackgroundReinterpret
        ),
        unit,
        linesReprocessed: followUp.linesReprocessed,
        needsBackgroundReinterpret: followUp.needsBackgroundReinterpret,
        effect: createMutationEffect({
          invalidatedDomains: [...KNOWLEDGE_DOMAINS],
          lexiconRevision: revision,
          reprocessingJobId: followUp.reprocessingJobId,
        }),
      };
    } catch (error) {
      const payload =
        error instanceof OntologyError
          ? failure(error.message)
          : toFailurePayload(error);
      return {
        ...payload,
        __typename: "UpsertUnitPayload" as const,
        needsBackgroundReinterpret: false,
      };
    }
  },

  retireUnit: async (_parent, { id }, context) => {
    const viewer = requireCurator(context);
    try {
      const { unit, revision, changedAliases } = await retireMeasureUnit(id);
      const followUp = await followUpUnitChange(
        revision,
        changedAliases,
        viewer.id
      );
      return {
        __typename: "UpsertUnitPayload",
        success: true,
        message: unitMessage(
          "retired",
          followUp.linesReprocessed,
          followUp.needsBackgroundReinterpret
        ),
        unit,
        linesReprocessed: followUp.linesReprocessed,
        needsBackgroundReinterpret: followUp.needsBackgroundReinterpret,
        effect: createMutationEffect({
          invalidatedDomains: [...KNOWLEDGE_DOMAINS],
          lexiconRevision: revision,
          reprocessingJobId: followUp.reprocessingJobId,
        }),
      };
    } catch (error) {
      const payload =
        error instanceof OntologyError
          ? failure(error.message)
          : toFailurePayload(error);
      return {
        ...payload,
        __typename: "UpsertUnitPayload" as const,
        needsBackgroundReinterpret: false,
      };
    }
  },
};

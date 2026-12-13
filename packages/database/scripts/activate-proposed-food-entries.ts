#!/usr/bin/env tsx
/**
 * Activates PROPOSED FOOD lexicon entries (concept may stay PROPOSED), bumps the lexicon revision, and reinterprets lines that mention those phrases so notes bind conceptId immediately.
 *
 * Usage:
 *   yarn workspace @peas/database db:backfill:activate-proposed-foods [--batch 200]
 */
import { parseArgs } from "node:util";

import { buildResolverContext } from "@peas/parser/v2";

import { prisma } from "../src/client.js";
import { backfillMentions } from "../src/repository/ontology/backfill.js";
import { loadResolverSnapshot } from "../src/repository/ontology/resolver-context.js";
import { bumpRevision } from "../src/repository/ontology/revision.js";

const { values } = parseArgs({
  options: {
    batch: { type: "string", default: "200" },
  },
});

const batchSize = Number.parseInt(values.batch, 10);
if (!Number.isInteger(batchSize) || batchSize < 1)
  throw new Error("--batch must be a positive integer");

try {
  const proposed = await prisma.lexiconEntry.findMany({
    where: {
      role: "FOOD",
      status: "PROPOSED",
      concept: { status: { not: "DEPRECATED" } },
    },
    select: { id: true, text: true, conceptId: true },
  });

  let phrases: string[] = [];
  let conceptIds: string[] = [];

  if (proposed.length > 0) {
    phrases = [...new Set(proposed.map((row) => row.text))];
    conceptIds = [
      ...new Set(
        proposed
          .map((row) => row.conceptId)
          .filter((id): id is string => typeof id === "string")
      ),
    ];

    const { activated, revision } = await prisma.$transaction(async (tx) => {
      const result = await tx.lexiconEntry.updateMany({
        where: { id: { in: proposed.map((row) => row.id) } },
        data: { status: "ACTIVE" },
      });
      const nextRevision = await bumpRevision(
        tx,
        "backfill:activate-proposed-foods"
      );
      return { activated: result.count, revision: nextRevision };
    });

    console.log(
      `Activated ${activated} FOOD entries; lexicon revision ${revision}.`
    );
  } else {
    // Migration may already have activated names; still reinterpret proposed foods.
    const activeProposed = await prisma.lexiconEntry.findMany({
      where: {
        role: "FOOD",
        status: "ACTIVE",
        concept: { status: "PROPOSED" },
      },
      select: { text: true, conceptId: true },
    });
    phrases = [...new Set(activeProposed.map((row) => row.text))];
    conceptIds = [
      ...new Set(
        activeProposed
          .map((row) => row.conceptId)
          .filter((id): id is string => typeof id === "string")
      ),
    ];
    if (phrases.length === 0) {
      console.log("No proposed-food lexicon entries to reinterpret.");
      process.exit(0);
    }
    const revision = await prisma.$transaction((tx) =>
      bumpRevision(tx, "backfill:reinterpret-proposed-foods")
    );
    console.log(
      `No PROPOSED FOOD entries left; reinterpreting ${phrases.length} ACTIVE names on proposed concepts (revision ${revision}).`
    );
  }

  const snapshot = await loadResolverSnapshot();
  const context = buildResolverContext(snapshot);
  const totals = await backfillMentions(context, {
    batchSize,
    prefilter: { phrases, conceptIds },
    onBatch: ({ checkpoint, totals: progress }) =>
      console.log(
        `checkpoint=${checkpoint} lines=${progress.lines} changed=${progress.mentionsChanged}`
      ),
  });

  console.log(
    `Done: ${totals.lines} lines, ${totals.mentionsChanged} mentions changed, ${totals.mentionsWritten} mentions written.`
  );
} finally {
  await prisma.$disconnect();
}

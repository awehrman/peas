/**
 * Seeds measure units from the parser UNIT_TABLE. Idempotent: inserts missing builtin ids only, so curator edits to display/aliases stick on re-seed.
 *
 * @example
 * await seedMeasureUnits() // { unitsAdded: 72, revision: 1 }
 * await seedMeasureUnits() // { unitsAdded: 0, revision: null }
 */
import { UNIT_TABLE } from "@peas/parser/v2";

import { prisma } from "../client.js";
import { bumpRevision } from "../repository/ontology/revision.js";

export interface MeasureUnitsSeedSummary {
  unitsAdded: number;
  revision: number | null;
}

export async function seedMeasureUnits(): Promise<MeasureUnitsSeedSummary> {
  return prisma.$transaction(async (tx) => {
    let unitsAdded = 0;
    let revision: number | null = null;

    for (const unit of UNIT_TABLE) {
      const existing = await tx.measureUnit.findUnique({
        where: { id: unit.id },
        select: { id: true },
      });
      if (existing) continue;

      revision ??= await bumpRevision(tx, "seed:units");
      await tx.measureUnit.create({
        data: {
          id: unit.id,
          dimension: unit.dimension,
          display: unit.display ?? null,
          aliases: unit.aliases,
          caseSensitiveAliases: unit.caseSensitiveAliases ?? [],
          abbreviations: unit.abbreviations ?? [],
          builtin: true,
          status: "ACTIVE",
        },
      });
      unitsAdded += 1;
    }

    return { unitsAdded, revision };
  });
}

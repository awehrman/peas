import {
  createNote,
  hasTestDatabase,
  resetDatabase,
} from "./int-helpers.js";

import {
  buildResolverContext,
  processIngredientLine,
} from "@peas/parser/v2";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "../../../client.js";
import { seedMeasureUnits } from "../../../seed/measure-units.js";
import { saveImportedLine } from "../backfill.js";
import {
  listMeasureUnits,
  retireMeasureUnit,
  upsertMeasureUnit,
} from "../measure-units.js";
import { reprocessAffectedPhrases } from "../preview.js";
import { loadResolverSnapshot } from "../resolver-context.js";

describe.skipIf(!hasTestDatabase)("measure units (integration)", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await resetDatabase();
  });

  it("seeds builtins idempotently and leaves curator display edits alone", async () => {
    const first = await seedMeasureUnits();
    expect(first.unitsAdded).toBeGreaterThan(10);
    expect(first.revision).toBeTypeOf("number");

    await upsertMeasureUnit({
      id: "tsp",
      dimension: "VOLUME",
      display: "teaspoon",
      aliases: ["tsp", "teaspoon", "teaspoons", "t"],
      abbreviations: ["tsp"],
    });

    const second = await seedMeasureUnits();
    expect(second.unitsAdded).toBe(0);
    expect(second.revision).toBeNull();

    const tsp = (await listMeasureUnits()).find((unit) => unit.id === "tsp");
    expect(tsp?.display).toBe("teaspoon");
    expect(tsp?.builtin).toBe(true);
  });

  it("loads active units into the resolver snapshot and hides retired ones", async () => {
    await seedMeasureUnits();
    await upsertMeasureUnit({
      id: "blob",
      dimension: "COUNT",
      display: "blob",
      aliases: ["blob", "blobs"],
    });

    let snapshot = await loadResolverSnapshot();
    expect(snapshot.units?.some((unit) => unit.id === "blob")).toBe(true);

    await retireMeasureUnit("blob");
    snapshot = await loadResolverSnapshot();
    expect(snapshot.units?.some((unit) => unit.id === "blob")).toBe(false);
    expect(
      (await listMeasureUnits({ includeDeprecated: true })).some(
        (unit) => unit.id === "blob" && unit.status === "DEPRECATED"
      )
    ).toBe(true);
  });

  it("reparses lines after a new unit alias is taught", async () => {
    await seedMeasureUnits();
    const noteId = await createNote("Unit reparse");
    const reference = "2 blobs butter";
    const beforeCtx = buildResolverContext(await loadResolverSnapshot());
    const { lineId } = await saveImportedLine(
      {
        noteId,
        blockIndex: 0,
        lineIndex: 0,
        reference,
        parseStatus: "COMPLETED_SUCCESSFULLY",
        isActive: true,
        parserVersion: "v2:test",
        result: processIngredientLine(reference, beforeCtx),
      },
      beforeCtx
    );

    const beforeQuantity = (
      await prisma.parsedIngredientLine.findUniqueOrThrow({
        where: { id: lineId },
        select: { quantity: true },
      })
    ).quantity as { unit?: { id?: string } } | null;
    expect(beforeQuantity?.unit?.id).not.toBe("blob");

    await upsertMeasureUnit({
      id: "blob",
      dimension: "COUNT",
      display: "blob",
      aliases: ["blob", "blobs"],
    });
    const reprocessed = await reprocessAffectedPhrases(["blob", "blobs"]);
    expect(reprocessed.linesReprocessed).toBe(1);

    const after = processIngredientLine(
      reference,
      buildResolverContext(await loadResolverSnapshot())
    );
    expect(after.line.segments[0]?.quantity).toMatchObject({
      kind: "EXACT",
      unit: { id: "blob", display: "blob" },
    });
  });
});

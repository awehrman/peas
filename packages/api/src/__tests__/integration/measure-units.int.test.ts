import {
  createUser,
  execute,
  hasTestDatabase,
  resetDatabase,
} from "./helpers.js";

import { prisma, seedMeasureUnits } from "@peas/database";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthUser } from "../../auth/session.js";
import { createApiServer } from "../../server.js";

const curation = vi.hoisted(() => ({ isOpen: true }));
vi.mock("../../context.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../context.js")>();
  return {
    ...actual,
    canCurateKnowledge: (
      viewer: Parameters<typeof actual.canCurateKnowledge>[0]
    ) => curation.isOpen || actual.isAdmin(viewer),
  };
});

const server = createApiServer({ development: false });

async function resetOntology(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    TRUNCATE "LexiconRevision", "MeasureUnit", "FoodConcept", "LexiconEntry",
      "AttributeDefinition", "PreparationOperation", "Discovery", "LexiconDecision",
      "IngredientMention"
    RESTART IDENTITY CASCADE
  `);
}

describe.skipIf(!hasTestDatabase)(
  "Measure unit resolvers (integration)",
  () => {
    let admin: AuthUser;

    beforeEach(async () => {
      await resetDatabase();
      await resetOntology();
      curation.isOpen = true;
      admin = await createUser({ username: "boss", admin: true });
      vi.stubGlobal(
        "fetch",
        vi.fn(
          async () =>
            new Response(JSON.stringify({ success: true }), { status: 200 })
        )
      );
    });

    afterAll(async () => {
      await resetOntology();
      await server.stop();
      await prisma.$disconnect();
    });

    it("lists seeded units and upserts a custom unit with display", async () => {
      await seedMeasureUnits();

      const listed = await execute<{
        measureUnits: Array<{ id: string; display: string | null }>;
      }>(
        server,
        admin,
        `query { measureUnits { id display aliases builtin status } }`
      );
      expect(listed.errors).toBeUndefined();
      expect(listed.data?.measureUnits.some((unit) => unit.id === "tsp")).toBe(
        true
      );

      const upserted = await execute<{
        upsertUnit: {
          success: boolean;
          unit: { id: string; display: string | null; aliases: string[] };
          needsBackgroundReinterpret: boolean;
        };
      }>(
        server,
        admin,
        `mutation ($input: UpsertUnitInput!) {
          upsertUnit(input: $input) {
            success
            message
            unit { id display aliases dimension builtin status }
            linesReprocessed
            needsBackgroundReinterpret
            effect { lexiconRevision }
          }
        }`,
        {
          input: {
            id: "blob",
            dimension: "COUNT",
            display: "blob",
            aliases: ["blob", "blobs"],
          },
        }
      );
      expect(upserted.errors).toBeUndefined();
      expect(upserted.data?.upsertUnit).toMatchObject({
        success: true,
        needsBackgroundReinterpret: false,
        unit: { id: "blob", display: "blob" },
      });

      const again = await execute<{
        measureUnits: Array<{ id: string }>;
      }>(
        server,
        admin,
        `query { measureUnits { id } }`
      );
      expect(again.data?.measureUnits.some((unit) => unit.id === "blob")).toBe(
        true
      );
    });
  }
);

#!/usr/bin/env tsx
/**
 * Loads the reviewed modifier seed and compositional food-part words as ACTIVE lexicon entries. Safe to run repeatedly. Run `db:seed:ontology` first.
 *
 * Usage:
 *   yarn workspace @peas/database db:seed:modifiers [path/to/modifiers.seed.json]
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { prisma } from "../src/client.js";
import {
  type ModifierSeedEntry,
  seedLexiconModifiers,
} from "../src/seed/lexicon-modifiers.js";

const fixturesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../parser/fixtures/lexicon"
);
const modifiersPath = process.argv[2]
  ? resolve(process.argv[2])
  : join(fixturesDir, "modifiers.seed.json");
const foodPartsPath = join(fixturesDir, "food-parts.seed.json");

function loadEntries(path: string): ModifierSeedEntry[] {
  const seed = JSON.parse(readFileSync(path, "utf8")) as {
    entries: ModifierSeedEntry[];
  };
  return seed.entries;
}

const entries = [
  ...loadEntries(modifiersPath),
  ...loadEntries(foodPartsPath),
];

seedLexiconModifiers(entries)
  .then((summary) => {
    console.log(
      `Modifiers + food parts: ${summary.created} created, ${summary.existing} already present` +
        (summary.revision === null
          ? " (revision unchanged)"
          : ` at revision ${summary.revision}`)
    );
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

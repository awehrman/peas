import type { DbClient } from "./helpers.js";
import { OntologyError } from "./helpers.js";
import { bumpRevision } from "./revision.js";

import type { UnitDefinition, UnitDimension } from "@peas/parser/v2";
import type { MeasureUnitStatus } from "@prisma/client";

import { prisma } from "../../client.js";

const UNIT_ID = /^[a-z][a-z0-9_]*$/;

export interface MeasureUnitRecord {
  id: string;
  dimension: UnitDimension;
  display: string | null;
  aliases: string[];
  caseSensitiveAliases: string[];
  abbreviations: string[];
  builtin: boolean;
  status: MeasureUnitStatus;
  updatedAt: Date;
}

export interface UpsertMeasureUnitInput {
  id: string;
  dimension: UnitDimension;
  display?: string | null;
  aliases: string[];
  caseSensitiveAliases?: string[];
  abbreviations?: string[];
}

function normalizeList(values: readonly string[] | undefined): string[] {
  return [
    ...new Set(
      (values ?? [])
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
    ),
  ];
}

function validateInput(input: UpsertMeasureUnitInput): {
  id: string;
  dimension: UnitDimension;
  display: string | null;
  aliases: string[];
  caseSensitiveAliases: string[];
  abbreviations: string[];
} {
  const id = input.id.trim().toLowerCase();
  if (!UNIT_ID.test(id))
    throw new OntologyError(
      "Unit id must start with a letter and use only lowercase letters, digits, and underscores"
    );

  const aliases = normalizeList(input.aliases);
  if (aliases.length === 0)
    throw new OntologyError("A unit needs at least one spelling");

  const caseSensitiveAliases = normalizeList(input.caseSensitiveAliases);
  const abbreviations = normalizeList(input.abbreviations);
  let display = input.display?.trim() || null;
  if (display) {
    const known = new Set([
      ...aliases.map((alias) => alias.toLowerCase()),
      ...caseSensitiveAliases,
    ]);
    if (!known.has(display) && !known.has(display.toLowerCase())) {
      // Custom display must also be matchable.
      aliases.push(display);
    }
  }

  return {
    id,
    dimension: input.dimension,
    display,
    aliases,
    caseSensitiveAliases,
    abbreviations,
  };
}

function toRecord(
  row: {
    id: string;
    dimension: UnitDimension;
    display: string | null;
    aliases: string[];
    caseSensitiveAliases: string[];
    abbreviations: string[];
    builtin: boolean;
    status: MeasureUnitStatus;
    updatedAt: Date;
  }
): MeasureUnitRecord {
  return {
    id: row.id,
    dimension: row.dimension,
    display: row.display,
    aliases: row.aliases,
    caseSensitiveAliases: row.caseSensitiveAliases,
    abbreviations: row.abbreviations,
    builtin: row.builtin,
    status: row.status,
    updatedAt: row.updatedAt,
  };
}

export function toUnitDefinition(row: MeasureUnitRecord): UnitDefinition {
  return {
    id: row.id,
    dimension: row.dimension,
    ...(row.display ? { display: row.display } : {}),
    aliases: row.aliases,
    ...(row.caseSensitiveAliases.length > 0
      ? { caseSensitiveAliases: row.caseSensitiveAliases }
      : {}),
    ...(row.abbreviations.length > 0
      ? { abbreviations: row.abbreviations }
      : {}),
  };
}

/**
 * Active measure units for the Units page and the resolver snapshot.
 */
export async function listMeasureUnits(
  {
    includeDeprecated = false,
  }: { includeDeprecated?: boolean } = {},
  db: DbClient = prisma
): Promise<MeasureUnitRecord[]> {
  const rows = await db.measureUnit.findMany({
    where: includeDeprecated ? undefined : { status: "ACTIVE" },
    orderBy: [{ dimension: "asc" }, { id: "asc" }],
  });
  return rows.map(toRecord);
}

/**
 * Creates or updates a measure unit and bumps the lexicon revision.
 *
 * @example
 * await upsertMeasureUnit({ id: "pat", dimension: "COUNT", aliases: ["pat", "pats"], display: "pat" })
 */
export async function upsertMeasureUnit(
  input: UpsertMeasureUnitInput,
  db: DbClient = prisma
): Promise<{ unit: MeasureUnitRecord; revision: number; changedAliases: string[] }> {
  const data = validateInput(input);

  return db.$transaction(async (tx) => {
    const existing = await tx.measureUnit.findUnique({
      where: { id: data.id },
    });
    const previousAliases = new Set([
      ...(existing?.aliases ?? []),
      ...(existing?.caseSensitiveAliases ?? []),
      ...(existing?.abbreviations ?? []),
    ].map((alias) => alias.toLowerCase()));

    const revision = await bumpRevision(tx, `unit:${data.id}`);
    const row = existing
      ? await tx.measureUnit.update({
          where: { id: data.id },
          data: {
            dimension: data.dimension,
            display: data.display,
            aliases: data.aliases,
            caseSensitiveAliases: data.caseSensitiveAliases,
            abbreviations: data.abbreviations,
            status: "ACTIVE",
          },
        })
      : await tx.measureUnit.create({
          data: {
            id: data.id,
            dimension: data.dimension,
            display: data.display,
            aliases: data.aliases,
            caseSensitiveAliases: data.caseSensitiveAliases,
            abbreviations: data.abbreviations,
            builtin: false,
            status: "ACTIVE",
          },
        });

    const nextAliases = [
      ...data.aliases,
      ...data.caseSensitiveAliases,
      ...data.abbreviations,
    ];
    const changedAliases = !existing
      ? nextAliases
      : nextAliases.filter(
          (alias) => !previousAliases.has(alias.toLowerCase())
        );

    return {
      unit: toRecord(row),
      revision,
      changedAliases: [...new Set(changedAliases)],
    };
  });
}

/**
 * Marks a measure unit deprecated and bumps the lexicon revision.
 */
export async function retireMeasureUnit(
  id: string,
  db: DbClient = prisma
): Promise<{ unit: MeasureUnitRecord; revision: number; changedAliases: string[] }> {
  const trimmed = id.trim();
  return db.$transaction(async (tx) => {
    const existing = await tx.measureUnit.findUnique({ where: { id: trimmed } });
    if (!existing) throw new OntologyError("That unit does not exist");
    if (existing.status === "DEPRECATED")
      return {
        unit: toRecord(existing),
        revision: await bumpRevision(tx, `unit:${trimmed}:noop`),
        changedAliases: [],
      };

    const revision = await bumpRevision(tx, `unit:${trimmed}:retire`);
    const row = await tx.measureUnit.update({
      where: { id: trimmed },
      data: { status: "DEPRECATED" },
    });
    return {
      unit: toRecord(row),
      revision,
      changedAliases: [
        ...existing.aliases,
        ...existing.caseSensitiveAliases,
        ...existing.abbreviations,
      ],
    };
  });
}

/** Snapshot shape for ACTIVE units. */
export async function loadActiveUnitDefinitions(
  db: DbClient = prisma
): Promise<UnitDefinition[]> {
  const rows = await listMeasureUnits({ includeDeprecated: false }, db);
  return rows.map(toUnitDefinition);
}

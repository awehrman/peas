import { prisma } from "../client.js";

import { bumpRevision } from "./ontology/revision.js";

export interface CleanupOptions {
  /** Also deletes food knowledge (see `OntologyCleanupCounts`), for starting over from the seeds. Off by default. */
  includeOntology?: boolean;
  /**
   * With `includeOntology`, keep VERIFIED (approved) concepts and the attribute/preparation vocabulary;
   * still deletes proposed/deprecated concepts, decisions, review cards, and related catalogs.
   */
  preserveApproved?: boolean;
}

export interface ImportCleanupCounts {
  recipes: number;
  notes: number;
  ingredientLines: number;
  evernoteMetadata: number;
  sources: number;
  websites: number;
  books: number;
  bookLookups: number;
  queueJobs: number;
  statusEvents: number;
  urls: number;
  categories: number;
  tags: number;
  discoveries: number;
  reinterpretRuns: number;
}

export interface OntologyCleanupCounts {
  concepts: number;
  lexiconEntries: number;
  attributeDefinitions: number;
  preparations: number;
  decisions: number;
  reviewCards: number;
  products: number;
  brands: number;
  ingredientTags: number;
  legacyMappings: number;
  healthSnapshots: number;
  conceptCategories: number;
}

export type CleanupCounts = ImportCleanupCounts &
  Partial<OntologyCleanupCounts>;

/**
 * Deletes everything an import created (DANGEROUS): notes, recipes, ingredient lines and their mentions, sources, note categories and tags, queue jobs, reinterpretation runs, corpus analytics snapshots (computed from those notes), and open or deferred discoveries left with no example lines. Users, food knowledge (concepts, lexicon, attributes, relationships), decisions, resolved and rejected discoveries, corpus health snapshots, and lexicon revisions are kept.
 *
 * With `includeOntology`, food knowledge goes too (see `deleteOntology`). With `preserveApproved`, verified concepts and the attribute/preparation vocabulary stay.
 *
 * @example
 * await cleanupAllData() // { deletedCounts: { notes: 12, ingredientLines: 340, ... } }
 * await cleanupAllData({ includeOntology: true }) // also { concepts: 33, lexiconEntries: 120, ... }
 * await cleanupAllData({ includeOntology: true, preserveApproved: true }) // proposed concepts gone; verified kept
 */
export async function cleanupAllData(
  options: CleanupOptions = {}
): Promise<{ deletedCounts: CleanupCounts }> {
  try {
    const recipes = (await prisma.recipe.deleteMany({})).count;
    const queueJobs = (await prisma.queueJob.deleteMany({})).count;
    const statusEvents = (await prisma.noteStatusEvent.deleteMany({})).count;

    // Mentions and their discovery evidence cascade with the lines
    const ingredientLines = (await prisma.parsedIngredientLine.deleteMany({}))
      .count;

    // Open review cards with no example lines left would show stale counts; decided ones stay as history
    const discoveries = (
      await prisma.discovery.deleteMany({
        where: { status: { in: ["OPEN", "DEFERRED"] }, evidence: { none: {} } },
      })
    ).count;
    const reinterpretRuns = (await prisma.reinterpretRun.deleteMany({})).count;
    await prisma.corpusAnalyticsSnapshot.deleteMany({});

    await prisma.parsedInstructionLine.deleteMany({});
    const notes = (await prisma.note.deleteMany({})).count;
    const evernoteMetadata = (await prisma.evernoteMetadata.deleteMany({}))
      .count;

    // URLs reference sources and websites; note links to sources cascade with the notes
    const urls = (await prisma.uRL.deleteMany({})).count;
    const websites = (await prisma.website.deleteMany({})).count;
    const bookLookups = (await prisma.bookLookup.deleteMany({})).count;
    const sources = (await prisma.source.deleteMany({})).count;
    const books = (await prisma.book.deleteMany({})).count;

    // Manual categories and tags come from imports and recipe edits; ingredient-rule (CONCEPT) categories are knowledge and stay, their memberships going with the notes
    const categories = (
      await prisma.category.deleteMany({ where: { kind: "MANUAL" } })
    ).count;
    const tags = (await prisma.tag.deleteMany({})).count;

    const deletedCounts: CleanupCounts = {
      recipes,
      notes,
      ingredientLines,
      evernoteMetadata,
      sources,
      websites,
      books,
      bookLookups,
      queueJobs,
      statusEvents,
      urls,
      categories,
      tags,
      discoveries,
      reinterpretRuns,
    };
    if (!options.includeOntology) return { deletedCounts };

    return {
      deletedCounts: {
        ...deletedCounts,
        ...(await deleteOntology({
          preserveApproved: Boolean(options.preserveApproved),
        })),
      },
    };
  } catch (error) {
    console.error("Failed to cleanup all data:", error);
    throw error;
  }
}

/**
 * Deletes food knowledge in one transaction. Full wipe removes concepts, lexicon, attributes, preparations, decisions, review cards, products, brands, tags, legacy mappings, and health snapshots. With `preserveApproved`, VERIFIED concepts (and their lexicon names / classifications) and the attribute/preparation vocabulary stay; proposed and deprecated concepts still go. Lexicon revisions are kept so the revision number keeps rising; a new reset revision tells cached lexicons to reload. Users are kept.
 */
async function deleteOntology(options: {
  preserveApproved: boolean;
}): Promise<OntologyCleanupCounts> {
  return prisma.$transaction(async (tx) => {
    const reviewCards = (await tx.discovery.deleteMany({})).count;
    const decisions = (await tx.lexiconDecision.deleteMany({})).count;
    const legacyMappings = (await tx.legacyIngredientMapping.deleteMany({}))
      .count;
    const products = (await tx.foodProduct.deleteMany({})).count;
    const brands = (await tx.brand.deleteMany({})).count;
    const ingredientTags = (await tx.ingredientTag.deleteMany({})).count;
    const healthSnapshots = (await tx.corpusHealthSnapshot.deleteMany({}))
      .count;

    if (!options.preserveApproved) {
      const lexiconEntries = (await tx.lexiconEntry.deleteMany({})).count;
      const conceptCategories = (
        await tx.category.deleteMany({ where: { kind: "CONCEPT" } })
      ).count;
      const concepts = (await tx.foodConcept.deleteMany({})).count;
      const attributeDefinitions = (await tx.attributeDefinition.deleteMany({}))
        .count;
      const preparations = (await tx.preparationOperation.deleteMany({})).count;
      await bumpRevision(tx, "reset:ontology");

      return {
        concepts,
        lexiconEntries,
        attributeDefinitions,
        preparations,
        decisions,
        reviewCards,
        products,
        brands,
        ingredientTags,
        legacyMappings,
        healthSnapshots,
        conceptCategories,
      };
    }

    // Drop ingredient-rule categories for foods that will not survive.
    const conceptCategories = (
      await tx.category.deleteMany({
        where: {
          kind: "CONCEPT",
          OR: [
            { conceptId: null },
            { concept: { status: { not: "VERIFIED" } } },
          ],
        },
      })
    ).count;

    const lexiconEntries = (
      await tx.lexiconEntry.deleteMany({
        where: { concept: { status: { not: "VERIFIED" } } },
      })
    ).count;

    const concepts = (
      await tx.foodConcept.deleteMany({
        where: { status: { not: "VERIFIED" } },
      })
    ).count;

    await bumpRevision(tx, "reset:ontology:preserve-approved");

    return {
      concepts,
      lexiconEntries,
      attributeDefinitions: 0,
      preparations: 0,
      decisions,
      reviewCards,
      products,
      brands,
      ingredientTags,
      legacyMappings,
      healthSnapshots,
      conceptCategories,
    };
  }, ONTOLOGY_RESET_TIMEOUT);
}

/** Interactive transactions default to 5 seconds; a large lexicon takes longer to delete. */
const ONTOLOGY_RESET_TIMEOUT = { timeout: 60_000 };

import { z } from "zod";

import { LEXICON_ROLES } from "../ast/types.js";
import {
  ENTRY_STATUSES,
  FOOD_RELATIONSHIP_TYPES,
  LEXICON_TERM_KINDS,
  PREP_POSITIONS,
} from "../ontology/types.js";

export const DISCOVERY_TYPES = [
  "UNKNOWN_FOOD_PHRASE",
  "UNKNOWN_MODIFIER",
  "ATTRIBUTE_INTERPRETATION",
  "IDENTITY_DECISION",
  "AMBIGUOUS_MATCH",
  "RELATIONSHIP_SUGGESTION",
  "STRUCTURAL_PATTERN",
  "VERIFIED_DRIFT",
  "GRAMMAR_REVIEW",
  "RESOLUTION_REVIEW",
] as const;
export type DiscoveryType = (typeof DISCOVERY_TYPES)[number];

export const DECISION_TYPES = [
  "MAP_TO_CONCEPT",
  "CREATE_CONCEPT",
  "CONCEPT_PLUS_ATTRIBUTE",
  "CLASSIFY_MODIFIER",
  "ADD_ATTRIBUTE_VALUE",
  "ADD_RELATIONSHIP",
  "MARK_AMBIGUOUS",
  "IGNORE_TOKEN",
  "FLAG_GRAMMAR_REVIEW",
  "RETIRE_ENTRY",
  "REJECT",
  "MERGE_CONCEPTS",
  "CORRECT_MENTION",
  "APPROVE_CONCEPT",
  "EDIT_CONCEPT",
  "EDIT_ENTRY",
  "REVERT",
] as const;
export type DecisionType = (typeof DECISION_TYPES)[number];

const phrase = z.string().trim().min(1);
const relationshipType = z.enum(FOOD_RELATIONSHIP_TYPES);

const modifierRoles = LEXICON_ROLES.filter((role) => role !== "FOOD") as [
  Exclude<(typeof LEXICON_ROLES)[number], "FOOD">,
  ...Exclude<(typeof LEXICON_ROLES)[number], "FOOD">[],
];

/** "boneless appears before chicken thigh in 41 notes" (adjacency mining). */
const adjacentHead = z.object({
  conceptId: z.uuid(),
  distinctNotes: z.number().int().nonnegative(),
});

/**
 * What the review queue found, stored as Discovery.payload. The `type` matches Discovery.type; `key` (the dedup key) lives on the row.
 *
 * @example UNKNOWN_FOOD_PHRASE      { type: "UNKNOWN_FOOD_PHRASE", phrase: "calamansi juice", headToken: "juice", suggestedHeadConceptIds: [<juice>] }
 * @example UNKNOWN_MODIFIER         { type: "UNKNOWN_MODIFIER", token: "spatchcocked", position: "PRE_HEAD", neighbors: ["chicken"], suggestedRoles: ["PREPARATION"], adjacentHeads: [{ conceptId: <chicken>, distinctNotes: 3 }] }
 * @example ATTRIBUTE_INTERPRETATION { type: "ATTRIBUTE_INTERPRETATION", phrase: "green", entryIds: [<color=green>, <ripeness=unripe>], headConceptId: <tomato> }
 * @example IDENTITY_DECISION        { type: "IDENTITY_DECISION", phrase: "smoked paprika", modifierEntryIds: [<smoked>], headConceptId: <paprika>, cooccurrence: 14 }
 * @example AMBIGUOUS_MATCH          { type: "AMBIGUOUS_MATCH", phrase: "cream", entryIds: [<heavy cream>, <sour cream>] }
 * @example RELATIONSHIP_SUGGESTION  { type: "RELATIONSHIP_SUGGESTION", sourceConceptId: <scallion>, targetConceptId: <onion>, relationshipType: "IS_A", evidence: "shares head token 'onion'" }
 * @example STRUCTURAL_PATTERN       { type: "STRUCTURAL_PATTERN", signature: "W U W", example: "small handful coriander, chopped", reason: "QUANTITY_IN_PHRASE", parserVersion: "2.0.0" }
 * @example VERIFIED_DRIFT           { type: "VERIFIED_DRIFT", mentionId: <m>, verifiedConceptId: <scallion>, proposedConceptId: <onion>, parserVersion: "2.0.0", lexiconRevision: 42 }
 * @example GRAMMAR_REVIEW           { type: "GRAMMAR_REVIEW", phrase: "may substitute currant jelly", example: "(may substitute currant, blackberry, or wild dewberry jelly)" }
 * @example RESOLUTION_REVIEW        { type: "RESOLUTION_REVIEW", phrase: "black pepper", conceptId: <pepper>, mentionId: <m>, reasons: ["dangling_degree:freshly"], unresolved: ["freshly"], danglingDegrees: [{ degree: "freshly", neighbor: "ground" }] }
 */
/** Set to "exploratory" on discoveries first found by an exploratory sweep; imports leave it out. */
const discoverySource = {
  source: z.literal("exploratory").optional(),
};

export const DiscoveryPayloadSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("UNKNOWN_FOOD_PHRASE"),
    ...discoverySource,
    phrase,
    headToken: z.string().min(1).nullable(),
    /** Lexemes next to the phrase ("chopped" in "1 cup chopped calamansi"). */
    neighbors: z.array(z.string().min(1)).optional(),
    /** Concepts named by a word inside the phrase ("juice" in "calamansi juice"): DERIVED_FROM hints. */
    suggestedHeadConceptIds: z.array(z.uuid()).optional(),
  }),
  z.object({
    type: z.literal("UNKNOWN_MODIFIER"),
    ...discoverySource,
    token: phrase,
    position: z.enum([...PREP_POSITIONS, "MEASUREMENT"]),
    neighbors: z.array(z.string().min(1)),
    /** Roles suggested by position and spelling ("-ly" before a preparation suggests DEGREE). */
    suggestedRoles: z.array(z.enum(modifierRoles)).optional(),
    adjacentHeads: z.array(adjacentHead).optional(),
  }),
  z.object({
    type: z.literal("ATTRIBUTE_INTERPRETATION"),
    ...discoverySource,
    phrase,
    entryIds: z.array(z.uuid()).min(1),
    headConceptId: z.uuid().nullable(),
  }),
  z.object({
    type: z.literal("IDENTITY_DECISION"),
    ...discoverySource,
    phrase,
    modifierEntryIds: z.array(z.uuid()).min(1),
    headConceptId: z.uuid(),
    cooccurrence: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal("AMBIGUOUS_MATCH"),
    ...discoverySource,
    phrase,
    entryIds: z.array(z.uuid()).min(2),
  }),
  z.object({
    type: z.literal("RELATIONSHIP_SUGGESTION"),
    ...discoverySource,
    sourceConceptId: z.uuid(),
    targetConceptId: z.uuid(),
    relationshipType,
    evidence: z.string().min(1),
  }),
  z.object({
    type: z.literal("STRUCTURAL_PATTERN"),
    ...discoverySource,
    /** `structureSignature` of the line, e.g. "W U W". */
    signature: z.string().min(1),
    /** The first line seen with this shape. */
    example: z.string().min(1),
    reason: z.enum(["UNPARSED", "QUANTITY_IN_PHRASE", "HEADING"]).optional(),
    parserVersion: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal("VERIFIED_DRIFT"),
    ...discoverySource,
    mentionId: z.uuid(),
    verifiedConceptId: z.uuid().nullable(),
    proposedConceptId: z.uuid().nullable(),
    parserVersion: z.string().min(1),
    lexiconRevision: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal("GRAMMAR_REVIEW"),
    ...discoverySource,
    phrase,
    /** Optional fuller line or span for the queue card. */
    example: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal("RESOLUTION_REVIEW"),
    ...discoverySource,
    /** Food head / line phrase for the queue card title. */
    phrase,
    /** Top candidate concept when one exists. */
    conceptId: z.uuid().nullable(),
    /**
     * Representative mention for CORRECT_MENTION. Filled when evidence is stored (discover emits null; backfill sets it).
     */
    mentionId: z.uuid().nullable(),
    /** Top candidate reasons (alternative:or, dangling_degree, …). */
    reasons: z.array(z.string().min(1)),
    /** Leftover unresolved texts on the mention. */
    unresolved: z.array(z.string().min(1)),
    /**
     * Degrees that could not attach, with the next word that should become a preparation
     * ("freshly" + "ground") so Teach can offer the right fix.
     */
    danglingDegrees: z
      .array(
        z.object({
          degree: phrase,
          neighbor: phrase,
        })
      )
      .optional(),
  }),
]);

/**
 * What a reviewer decided, stored as LexiconDecision.payload. Phase 4 applies the side effects; Phase 2 only validates and records.
 *
 * @example MAP_TO_CONCEPT         { type: "MAP_TO_CONCEPT", phrase: "spring onions", conceptId: <scallion>, kind: "REGIONAL" }
 * @example EDIT_CONCEPT           { type: "EDIT_CONCEPT", conceptId: <scallion>, canonicalName: "green onion", addNames: [{ text: "green onions", kind: "PLURAL" }], retireEntryIds: [<"scalion" typo>], addRelationships: [{ targetConceptId: <onion>, relationshipType: "IS_A" }] }
 * @example MAP_TO_CONCEPT         { type: "MAP_TO_CONCEPT", phrase: "pepper", conceptId: <black pepper>, kind: "ALIAS", exclusive: true } // "pepper" now only means black pepper
 * @example CREATE_CONCEPT         { type: "CREATE_CONCEPT", canonicalName: "smoked paprika", phrase: "smoked paprika", relationships: [{ targetConceptId: <paprika>, relationshipType: "IS_A" }] }
 * @example CREATE_CONCEPT         { type: "CREATE_CONCEPT", canonicalName: "venison backstrap", phrase: "venison backstrap", relationships: [{ createTarget: { canonicalName: "venison" }, relationshipType: "PART_OF" }] } // both foods land in needs review
 * @example CONCEPT_PLUS_ATTRIBUTE { type: "CONCEPT_PLUS_ATTRIBUTE", phrase: "whole milk", modifierText: "whole", conceptId: <milk>, attributeValueIds: [<fat_content=whole>] }
 * @example CLASSIFY_MODIFIER      { type: "CLASSIFY_MODIFIER", token: "roughly", role: "DEGREE", valueKey: "rough" }
 * @example CLASSIFY_MODIFIER      { type: "CLASSIFY_MODIFIER", token: "zest", role: "FOOD_PART", valueKey: "zest" }
 * @example CLASSIFY_MODIFIER      { type: "CLASSIFY_MODIFIER", token: "fresh", role: "ATTRIBUTE", attributeValueId: <freshness=fresh>, applicableConceptIds: [<spinach>] }
 * @example ADD_ATTRIBUTE_VALUE    { type: "ADD_ATTRIBUTE_VALUE", definitionId: <color>, key: "purple", label: "Purple" }
 * @example ADD_RELATIONSHIP       { type: "ADD_RELATIONSHIP", sourceConceptId: <buttermilk>, targetConceptId: <milk>, relationshipType: "DERIVED_FROM" }
 * @example MARK_AMBIGUOUS         { type: "MARK_AMBIGUOUS", phrase: "cream", entryIds: [<heavy cream>, <sour cream>] }
 * @example IGNORE_TOKEN           { type: "IGNORE_TOKEN", token: "good-quality" }
 * @example REJECT                 { type: "REJECT", reason: "Not an ingredient (instruction text)" }
 * @example MERGE_CONCEPTS         { type: "MERGE_CONCEPTS", survivorId: <scallion>, mergedId: <green onion> }
 * @example CORRECT_MENTION        { type: "CORRECT_MENTION", mentionId: <m>, conceptId: <shallot>, attributeValueIds: [], teachPhrase: "echalote" }
 * @example EDIT_ENTRY             { type: "EDIT_ENTRY", entryId: <"finely">, text: "finely", role: "DEGREE", valueKey: "fine", status: "DEPRECATED" } // retire "finely"
 * @example EDIT_ENTRY             { type: "EDIT_ENTRY", entryId: <"green" color=green>, text: "green", role: "ATTRIBUTE", attributeValueId: <ripeness=unripe>, status: "ACTIVE" } // repoint "green"
 * @example REVERT                 { type: "REVERT", decisionId: <d> }
 */
export const DecisionPayloadSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("MAP_TO_CONCEPT"),
    phrase,
    conceptId: z.uuid(),
    kind: z.enum(LEXICON_TERM_KINDS),
    /** Deprecate every other FOOD entry for the phrase, so it stops being ambiguous. */
    exclusive: z.boolean().optional(),
  }),
  z
    .object({
      type: z.literal("CREATE_CONCEPT"),
      canonicalName: phrase,
      phrase,
      relationships: z.array(
        z
          .object({
            relationshipType,
            /** Existing related food. */
            targetConceptId: z.uuid().optional(),
            /** Create the related food in the same decision (also PROPOSED). */
            createTarget: z.object({ canonicalName: phrase }).optional(),
          })
          .refine(
            (row) =>
              Boolean(row.targetConceptId) !== Boolean(row.createTarget),
            {
              message:
                "Each relationship needs either targetConceptId or createTarget",
            }
          )
      ),
      /**
       * Plural spelling when the source phrase was already plural (e.g. canonicalName "venison chop", plural "venison chops"). Omit or null for no plural entry — never invent one from a singular name.
       */
      plural: phrase.nullable().optional(),
      /** Characterizing attributes stored on the concept (whole milk: fat_content=whole). */
      attributeValueIds: z.array(z.uuid()).optional(),
      /** When teaching from a note line, settle that mention onto the new concept. */
      mentionId: z.uuid().optional(),
    })
    .refine(
      (payload) =>
        !payload.relationships.some(
          (row) =>
            row.createTarget &&
            row.createTarget.canonicalName.trim().toLowerCase() ===
              payload.canonicalName.trim().toLowerCase()
        ),
      {
        message: "The related food must be a different name from the new concept",
      }
    ),
  z.object({
    type: z.literal("CONCEPT_PLUS_ATTRIBUTE"),
    phrase,
    /** The modifier word(s) to store as ATTRIBUTE entries ("whole"); existing entries are activated either way. */
    modifierText: phrase.optional(),
    conceptId: z.uuid(),
    attributeValueIds: z.array(z.uuid()).min(1),
  }),
  z
    .object({
      type: z.literal("CLASSIFY_MODIFIER"),
      token: phrase,
      role: z.enum(modifierRoles),
      attributeValueId: z.uuid().optional(),
      preparationId: z.uuid().optional(),
      valueKey: z.string().min(1).optional(),
      /** For ATTRIBUTE: concepts the value's dimension applies to (adds applicability rows). */
      applicableConceptIds: z.array(z.uuid()).optional(),
      /** Create this attribute value (and optionally its dimension), then classify the token against it. */
      newAttribute: z
        .object({
          definitionId: z.uuid().optional(),
          /** When set, create this dimension first (mutually exclusive with definitionId). */
          newDefinition: z
            .object({
              key: z
                .string()
                .regex(/^[a-z][a-z0-9_]*$/, "Use a lowercase snake_case key"),
              name: phrase,
            })
            .optional(),
          key: z
            .string()
            .regex(/^[a-z][a-z0-9_]*$/, "Use a lowercase snake_case key"),
          label: phrase,
        })
        .refine(
          (value) =>
            (value.definitionId !== undefined) !==
            (value.newDefinition !== undefined),
          {
            message: "Provide either definitionId or newDefinition",
          }
        )
        .optional(),
      /** Create this preparation, then classify the token against it. */
      newPreparation: z
        .object({
          key: z
            .string()
            .regex(/^[a-z][a-z0-9_]*$/, "Use a lowercase snake_case key"),
          label: phrase,
        })
        .optional(),
    })
    .refine(
      (payload) =>
        (payload.role === "ATTRIBUTE" &&
          (payload.attributeValueId !== undefined ||
            payload.newAttribute !== undefined)) ||
        (payload.role === "PREPARATION" &&
          (payload.preparationId !== undefined ||
            payload.newPreparation !== undefined)) ||
        ([
          "DEGREE",
          "MEASUREMENT_MODIFIER",
          "INSTRUCTION",
          "COMMENT",
          "FOOD_PART",
        ].includes(payload.role) &&
          payload.valueKey !== undefined),
      {
        message:
          "The target must match the role (existing id, newAttribute/newPreparation, or valueKey)",
      }
    ),
  z.object({
    type: z.literal("ADD_ATTRIBUTE_VALUE"),
    definitionId: z.uuid(),
    key: z
      .string()
      .regex(/^[a-z][a-z0-9_]*$/, "Use a lowercase snake_case key"),
    label: phrase,
    applicableConceptIds: z.array(z.uuid()).optional(),
  }),
  z
    .object({
      type: z.literal("ADD_RELATIONSHIP"),
      sourceConceptId: z.uuid(),
      targetConceptId: z.uuid(),
      relationshipType,
    })
    .refine((payload) => payload.sourceConceptId !== payload.targetConceptId, {
      message: "A concept cannot relate to itself",
    }),
  z.object({
    type: z.literal("MARK_AMBIGUOUS"),
    phrase,
    entryIds: z.array(z.uuid()).min(2),
  }),
  z.object({
    type: z.literal("IGNORE_TOKEN"),
    token: phrase,
    /** Open a non-blocking GRAMMAR_REVIEW discovery for later advanced parsing. */
    flagForGrammarReview: z.boolean().optional(),
  }),
  /** Queue a whole line (or phrase) for grammar review without changing the parse. */
  z.object({
    type: z.literal("FLAG_GRAMMAR_REVIEW"),
    phrase,
    /** Optional fuller example text for the Teach card. */
    example: z.string().min(1).optional(),
    /** Parsed ingredient line id — used as the discovery key and for evidence. */
    lineId: z.uuid().optional(),
  }),
  /** Retire a lexicon entry so it stops matching on future parses. */
  z.object({
    type: z.literal("RETIRE_ENTRY"),
    entryId: z.uuid(),
  }),
  z.object({ type: z.literal("REJECT"), reason: phrase }),
  z
    .object({
      type: z.literal("MERGE_CONCEPTS"),
      survivorId: z.uuid(),
      mergedId: z.uuid(),
    })
    .refine((payload) => payload.survivorId !== payload.mergedId, {
      message: "A concept cannot be merged into itself",
    }),
  z.object({
    type: z.literal("CORRECT_MENTION"),
    mentionId: z.uuid(),
    conceptId: z.uuid().nullable(),
    attributeValueIds: z.array(z.uuid()),
    /** Also teach the phrase as an ALIAS of `conceptId` ("teach from correction"). */
    teachPhrase: phrase.optional(),
  }),
  /** Promotes a PROPOSED concept to VERIFIED. FOOD names are already ACTIVE at create time; leftover PROPOSED FOOD entries are activated as a safety net for older rows. */
  z.object({ type: z.literal("APPROVE_CONCEPT"), conceptId: z.uuid() }),
  /** The ingredient card's lexicon changes as one decision: rename, names added, re-kinded, or retired, and parents added or retired. Relationships are named by target and type (the source is the concept). */
  z.object({
    type: z.literal("EDIT_CONCEPT"),
    conceptId: z.uuid(),
    canonicalName: phrase.optional(),
    addNames: z
      .array(z.object({ text: phrase, kind: z.enum(LEXICON_TERM_KINDS) }))
      .optional(),
    setNameKinds: z
      .array(z.object({ entryId: z.uuid(), kind: z.enum(LEXICON_TERM_KINDS) }))
      .optional(),
    retireEntryIds: z.array(z.uuid()).optional(),
    addRelationships: z
      .array(z.object({ targetConceptId: z.uuid(), relationshipType }))
      .optional(),
    retireRelationships: z
      .array(z.object({ targetConceptId: z.uuid(), relationshipType }))
      .optional(),
  }),
  /** One lexicon entry as it should read after the edit (the lexicon page). Changing the text's match key, the role, or the target retires the entry and adds its replacement; changing only the status, a food name's kind, or the spelling updates it in place. */
  z
    .object({
      type: z.literal("EDIT_ENTRY"),
      entryId: z.uuid(),
      text: phrase,
      role: z.enum(LEXICON_ROLES),
      /** FOOD entries only. */
      kind: z.enum(LEXICON_TERM_KINDS).optional(),
      conceptId: z.uuid().optional(),
      attributeValueId: z.uuid().optional(),
      preparationId: z.uuid().optional(),
      valueKey: z.string().min(1).optional(),
      status: z.enum(ENTRY_STATUSES),
    })
    .refine(
      (payload) =>
        (payload.role === "FOOD" && payload.conceptId !== undefined) ||
        (payload.role === "ATTRIBUTE" &&
          payload.attributeValueId !== undefined) ||
        (payload.role === "PREPARATION" &&
          payload.preparationId !== undefined) ||
        ([
          "DEGREE",
          "MEASUREMENT_MODIFIER",
          "INSTRUCTION",
          "COMMENT",
          "FOOD_PART",
        ].includes(payload.role) &&
          payload.valueKey !== undefined),
      {
        message:
          "The target must match the role (conceptId, attributeValueId, preparationId, or valueKey)",
      }
    ),
  z.object({ type: z.literal("REVERT"), decisionId: z.uuid() }),
]);

const effectRow = z.object({
  table: z.string().min(1),
  id: z.uuid(),
  /** The row's status before the decision, so REVERT can restore it ("PROPOSED" for an entry the decision activated). */
  previous: z.string().min(1).optional(),
  /** A lexicon entry's kind before EDIT_CONCEPT changed it ("ALIAS" for a name promoted to CANONICAL). */
  previousKind: z.string().min(1).optional(),
  /** A concept's canonical name before EDIT_CONCEPT renamed it. */
  previousName: z.string().min(1).optional(),
  /** A lexicon entry's spelling before EDIT_ENTRY respelled it ("Kosher Salt" for "kosher salt"). */
  previousText: z.string().min(1).optional(),
});

/**
 * Ids a decision created, changed, or retired, stored as LexiconDecision.effects so REVERT can undo exactly that.
 *
 * @example
 * { created: [{ table: "LexiconEntry", id: <e> }], updated: [{ table: "LexiconEntry", id: <e2>, previous: "PROPOSED" }], deprecated: [{ table: "FoodConcept", id: <green onion>, previous: "VERIFIED" }],
 *   applicabilityAdded: [{ definitionId: <bone>, conceptId: <chicken> }] }
 */
export const DecisionEffectsSchema = z.object({
  created: z.array(effectRow),
  updated: z.array(effectRow),
  deprecated: z.array(effectRow),
  /** Applicability rows have a composite key, so they are listed separately. */
  applicabilityAdded: z
    .array(z.object({ definitionId: z.uuid(), conceptId: z.uuid() }))
    .optional(),
});

export type DiscoveryPayload = z.infer<typeof DiscoveryPayloadSchema>;
export type DecisionPayload = z.infer<typeof DecisionPayloadSchema>;
export type DecisionEffects = z.infer<typeof DecisionEffectsSchema>;

export const EMPTY_DECISION_EFFECTS: DecisionEffects = {
  created: [],
  updated: [],
  deprecated: [],
};

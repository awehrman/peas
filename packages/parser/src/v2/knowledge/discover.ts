import type { DiscoveryPayload } from "./schemas.js";

import type {
  IngredientSegmentSyntax,
  LexemeItem,
  LexiconRole,
  PhraseItem,
  TextSpan,
} from "../ast/types.js";
import { phraseText } from "../debug/describe.js";
import { entryMatchKey, entryTokenKeys } from "../lexicon/token-trie.js";
import { normalizeText } from "../normalize/normalize-text.js";
import type { ResolverContext } from "../resolve/context.js";
import type { IngredientLineResult } from "../resolve/process-line.js";
import {
  FUNCTION_WORDS,
  type SegmentResolution,
} from "../resolve/resolve-segment.js";
import type { ResolutionCandidate } from "../resolve/schemas.js";

import { structuralIssue } from "./structure-signature.js";

/**
 * Something one line suggests a reviewer should look at. The backfill groups these by `(payload.type, key)` across lines and stores the span as evidence on the mention for `segmentIndex`.
 *
 * @example
 * // "3 tablespoons calamansi juice"
 * { key: "calamansi juice", segmentIndex: 0, span: { start: 14, end: 29, text: "calamansi juice" },
 *   payload: { type: "UNKNOWN_FOOD_PHRASE", phrase: "calamansi juice", headToken: "juice", neighbors: [], suggestedHeadConceptIds: [] } }
 */
export interface LineDiscovery {
  key: string;
  payload: DiscoveryPayload;
  segmentIndex: number;
  span: TextSpan;
}

export interface DiscoveryConfig {
  /** IDENTITY_DECISION discoveries enter the review queue once this many distinct notes support them. */
  identityMinNotes: number;
}

export const DEFAULT_DISCOVERY_CONFIG: DiscoveryConfig = {
  // Show once any note supports them; curators still see low-evidence cards in a small corpus.
  identityMinNotes: 1,
};

type Zone = "measurement" | "main" | "trailing" | "paren";
type ModifierRole = Exclude<LexiconRole, "FOOD">;

const foodIndexCache = new WeakMap<ResolverContext, Map<string, string[]>>();

/** FOOD entry match key -> concept ids, including proposed entries (useful hints even when conservative parsing ignores them). */
function foodIndex(context: ResolverContext): Map<string, string[]> {
  const cached = foodIndexCache.get(context);
  if (cached) return cached;
  const index = new Map<string, string[]>();
  const add = (key: string, conceptId: string) => {
    const ids = index.get(key) ?? [];
    if (!ids.includes(conceptId)) ids.push(conceptId);
    index.set(key, ids);
  };
  for (const entry of context.entries.values()) {
    if (entry.role === "FOOD" && entry.conceptId)
      add(entryMatchKey(entry.text), entry.conceptId);
  }
  foodIndexCache.set(context, index);
  return index;
}

function keyOf(text: string): string {
  return normalizeText(text).text.toLowerCase().trim();
}

function isWord(item: PhraseItem): boolean {
  return item.kind !== "PUNCT";
}

function isFunctionWord(item: PhraseItem | undefined): boolean {
  return (
    item?.kind === "UNKNOWN" && FUNCTION_WORDS.has(item.span.text.toLowerCase())
  );
}

function within(span: TextSpan, outer: TextSpan): boolean {
  return span.start >= outer.start && span.end <= outer.end;
}

function lexemeRoles(item: PhraseItem | undefined): readonly LexiconRole[] {
  return item?.kind === "LEXEME" ? item.roles : [];
}

/** The items of each zone that belong to this mention (a coordination part covers only part of the segment). */
function zonesOf(
  segment: IngredientSegmentSyntax,
  mention: SegmentResolution
): Record<Zone, PhraseItem[]> {
  const inMention = (item: PhraseItem) => within(item.span, mention.span);
  return {
    measurement: segment.measurementModifiers.filter(inMention),
    main: segment.phrase.filter(inMention),
    trailing: (segment.trailing?.phrase ?? []).filter(inMention),
    paren: segment.parentheticals.flatMap((parenthetical) =>
      parenthetical.phrase.filter(inMention)
    ),
  };
}

function headIndexOf(
  main: PhraseItem[],
  candidate: ResolutionCandidate
): number {
  for (let index = main.length - 1; index >= 0; index -= 1) {
    const item = main[index];
    if (
      item?.kind === "LEXEME" &&
      candidate.entryId &&
      item.entryIds.includes(candidate.entryId)
    )
      return index;
  }
  return -1;
}

function suggestRoles(
  token: string,
  zone: Zone,
  isPreHead: boolean,
  next: PhraseItem | undefined
): ModifierRole[] {
  const lower = token.toLowerCase();
  const nextRoles = lexemeRoles(next);
  if (zone === "measurement") return ["MEASUREMENT_MODIFIER"];
  if (
    lower.endsWith("ly") &&
    (nextRoles.includes("PREPARATION") ||
      nextRoles.includes("MEASUREMENT_MODIFIER"))
  )
    return ["DEGREE"];
  if (zone === "paren") return ["INSTRUCTION", "ATTRIBUTE"];
  if (zone === "trailing") return ["PREPARATION", "INSTRUCTION"];
  if (lower.endsWith("ed"))
    return isPreHead ? ["PREPARATION", "ATTRIBUTE"] : ["PREPARATION"];
  return isPreHead ? ["ATTRIBUTE"] : ["PREPARATION", "INSTRUCTION"];
}

/**
 * Discoveries suggested by one processed line (Phase 4b):
 *
 * - UNKNOWN_FOOD_PHRASE: no FOOD head; the key is the unknown run in head position ("calamansi juice"), with FOOD entries for words inside it as DERIVED_FROM hints. An orphan FOOD_PART with no other food on the line ("ground cloves") is also discovered so the spice can be taught as a food; FOOD_PART next to a known food stays a part. For unresolved yield-from products, the key is the composed name ("orange zest") when the product words are already known FOOD_PART lexemes. When a head did resolve but leftover unknown runs remain (typical of "A or B" alternatives where only B matched), each leftover run is also an UNKNOWN_FOOD_PHRASE so Teach can teach the missing side.
 * - UNKNOWN_MODIFIER: an unknown word next to a known lexeme ("loosely" before "packed"), with roles suggested by position and spelling. Active FOOD_PART tokens are not unknown when a FOOD head is present.

 * - ATTRIBUTE_INTERPRETATION: an attribute with several or no applicable meanings for the head; key `${text}|${headConceptId}`.
 * - IDENTITY_DECISION: an attribute right before the head ("whole" + "milk") whose two-word phrase has no FOOD entry. The review queue shows these once at least `identityMinNotes` distinct notes support them (default 1).
 * - AMBIGUOUS_MATCH: a head phrase that names several concepts ("pepper").
 * - RESOLUTION_REVIEW: a mention that needs human review — NEEDS_REVIEW status (OR alternatives, dangling degree, inapplicable attribute, …) or leftover unresolved spans on an otherwise resolved reading. Skipped when AMBIGUOUS_MATCH already covers a NEEDS_REVIEW with no leftovers.
 *
 * Pure and deterministic; one line yields at most one discovery per type and key.
 *
 * @example
 * discover(processIngredientLine("2 cups organic milk", context), context)
 * // [{ key: "organic", payload: { type: "UNKNOWN_MODIFIER", token: "organic", position: "PRE_HEAD", neighbors: ["milk"], suggestedRoles: ["ATTRIBUTE"] }, ... }]
 */
export function discover(
  result: IngredientLineResult,
  context: ResolverContext
): LineDiscovery[] {
  const found = new Map<string, LineDiscovery>();
  const add = (discovery: LineDiscovery) => {
    const id = `${discovery.payload.type}|${discovery.key}`;
    if (!found.has(id)) found.set(id, discovery);
  };
  const raw = result.line.raw;

  for (const mention of result.mentions) {
    const segment = result.line.segments[mention.segmentIndex];
    if (!segment) continue;
    const zones = zonesOf(segment, mention);
    const top = mention.resolution.candidates[0];
    const segmentIndex = mention.segmentIndex;

    if (!top) {
      const yieldFood = missingYieldComposedFood(
        segment,
        zones.main,
        mention.span,
        context
      );
      if (yieldFood) add({ ...yieldFood, segmentIndex });
      else {
        const unknownFood = unknownFoodPhrase(zones.main, raw, context);
        if (unknownFood) add({ ...unknownFood, segmentIndex });
      }
      continue;
    }

    const headIndex = headIndexOf(zones.main, top);
    for (const zone of ["measurement", "main", "trailing", "paren"] as const) {
      for (const modifier of unknownModifiers(zones[zone], zone, headIndex))
        add({ ...modifier, segmentIndex });
    }

    for (const leftover of unknownFoodFromUnresolved(
      mention.resolution.unresolved,
      zones.main,
      raw,
      context
    ))
      add({ ...leftover, segmentIndex });

    for (const discovery of attributeInterpretations(zones.main, top, context))
      add({ ...discovery, segmentIndex });

    const identity = identityDecision(zones.main, headIndex, top, raw, context);
    if (identity) add({ ...identity, segmentIndex });

    const ambiguous = ambiguousMatch(zones.main, headIndex, mention, context);
    if (ambiguous) add({ ...ambiguous, segmentIndex });

    const review = resolutionReview(
      mention,
      context,
      Boolean(ambiguous),
      found,
      zones.main
    );
    if (review) add({ ...review, segmentIndex });
  }

  const issue = structuralIssue(result.line);
  if (issue)
    add({
      key: issue.signature,
      segmentIndex: issue.segmentIndex,
      span: issue.span,
      payload: {
        type: "STRUCTURAL_PATTERN",
        signature: issue.signature,
        example: raw,
        reason: issue.reason,
        parserVersion: result.line.parserVersion,
      },
    });

  return [...found.values()];
}

type Found = Omit<LineDiscovery, "segmentIndex">;

/**
 * When yield-from composition cannot resolve (source known, product is FOOD_PART or unknown),
 * ask for the composed food "{source} {product}" instead of teaching bare "zest".
 */
/** Last FOOD_PART on the product side, else the trailing unknown/content words (skips prep paint). */
function yieldProductHead(productMain: PhraseItem[]): string {
  for (let index = productMain.length - 1; index >= 0; index -= 1) {
    const item = productMain[index];
    if (item?.kind === "LEXEME" && item.roles.includes("FOOD_PART"))
      return item.span.text.toLowerCase();
  }
  const words = productMain.filter(
    (item) =>
      item.kind !== "PUNCT" &&
      !isFunctionWord(item) &&
      (item.kind === "UNKNOWN" ||
        (item.kind === "LEXEME" && !item.roles.includes("PREPARATION") &&
          !item.roles.includes("DEGREE") &&
          !item.roles.includes("MEASUREMENT_MODIFIER") &&
          !item.roles.includes("INSTRUCTION") &&
          !item.roles.includes("COMMENT")))
  );
  return phraseText(words).trim().toLowerCase();
}

function missingYieldComposedFood(
  segment: IngredientSegmentSyntax,
  productMain: PhraseItem[],
  mentionSpan: TextSpan,
  context: ResolverContext
): Found | null {
  const yieldFrom = segment.yieldFrom;
  if (!yieldFrom) return null;
  const sourceText = phraseText(yieldFrom.phrase).trim().toLowerCase();
  const productText = yieldProductHead(productMain);
  if (!sourceText || !productText) return null;

  const composed = `${sourceText} ${productText}`;
  const composedKey = entryMatchKey(composed);
  for (const entry of context.entries.values()) {
    if (entry.role !== "FOOD" || !entry.conceptId) continue;
    if ((entry.status ?? "ACTIVE") !== "ACTIVE") continue;
    if (entryMatchKey(entry.text) === composedKey) return null;
  }

  const index = foodIndex(context);
  const words = entryTokenKeys(composed).filter((token) =>
    /[\p{L}\p{N}]/u.test(token)
  );
  const suggested = [
    ...new Set(words.flatMap((word) => index.get(word) ?? [])),
  ];

  return {
    key: keyOf(composed),
    span: mentionSpan,
    payload: {
      type: "UNKNOWN_FOOD_PHRASE",
      phrase: composed,
      headToken: words[words.length - 1] ?? null,
      neighbors: [],
      suggestedHeadConceptIds: suggested,
    },
  };
}

function unknownFoodPhrase(
  main: PhraseItem[],
  raw: string,
  context: ResolverContext
): Found | null {
  if (main.length === 0) return null;
  let end = main.length - 1;
  while (end >= 0 && (main[end]?.kind === "PUNCT" || isFunctionWord(main[end])))
    end -= 1;
  let start = end;
  while (start - 1 >= 0 && main[start - 1]?.kind !== "LEXEME") start -= 1;
  while (
    start <= end &&
    (main[start]?.kind === "PUNCT" || isFunctionWord(main[start]))
  )
    start += 1;
  const first = main[start];
  const last = main[end];
  if (!first || !last || start > end) return null;
  const lastIsFoodPart =
    last.kind === "LEXEME" && last.roles.includes("FOOD_PART");
  if (last.kind !== "UNKNOWN" && !lastIsFoodPart) return null;
  // Reached only when resolution found no FOOD head. Covers "calamansi juice"
  // (unknown + FOOD_PART) and orphan parts like "ground cloves" / bare "cloves"
  // so a spice can be taught as a food; FOOD_PART next to a real food never
  // lands here.

  const span: TextSpan = {
    start: first.span.start,
    end: last.span.end,
    text: raw.slice(first.span.start, last.span.end),
  };
  return foodPhraseDiscovery(span, main, start, context);
}

/**
 * Unknown runs left on a mention that already has a FOOD head (e.g. "frenched antelope chops or large venison chops" resolving to venison). Single unknowns next to a known lexeme stay UNKNOWN_MODIFIER; multi-word or isolated runs become UNKNOWN_FOOD_PHRASE for Teach.
 */
function unknownFoodFromUnresolved(
  unresolved: readonly TextSpan[],
  main: PhraseItem[],
  raw: string,
  context: ResolverContext
): Found[] {
  const results: Found[] = [];
  for (const span of unresolved) {
    const items = main.filter(
      (item) => item.span.start >= span.start && item.span.end <= span.end
    );
    const unknowns = items.filter(
      (item) => item.kind === "UNKNOWN" && !isFunctionWord(item)
    );
    if (unknowns.length === 0) continue;

    if (unknowns.length === 1) {
      const only = unknowns[0]!;
      const previous = main
        .filter((item) => item.span.end <= only.span.start)
        .reverse()
        .find(isWord);
      const next = main
        .filter((item) => item.span.start >= only.span.end)
        .find(isWord);
      // Adjacent to a known lexeme → UNKNOWN_MODIFIER already covers it.
      if (previous?.kind === "LEXEME" || next?.kind === "LEXEME") continue;
    }

    const first = unknowns[0]!;
    const last = unknowns[unknowns.length - 1]!;
    const foodSpan: TextSpan = {
      start: first.span.start,
      end: last.span.end,
      text: raw.slice(first.span.start, last.span.end),
    };
    const startIndex = main.findIndex(
      (item) =>
        item.span.start === first.span.start && item.span.end === first.span.end
    );
    results.push(foodPhraseDiscovery(foodSpan, main, startIndex, context));
  }
  return results;
}

function foodPhraseDiscovery(
  span: TextSpan,
  main: PhraseItem[],
  startIndex: number,
  context: ResolverContext
): Found {
  const words = entryTokenKeys(span.text).filter((token) =>
    /[\p{L}\p{N}]/u.test(token)
  );
  const index = foodIndex(context);
  const suggested = [
    ...new Set(words.flatMap((word) => index.get(word) ?? [])),
  ];
  const neighbors =
    startIndex >= 0
      ? main
          .slice(0, startIndex)
          .filter((item) => item.kind === "LEXEME")
          .map((item) => item.span.text)
      : [];

  return {
    key: keyOf(span.text),
    span,
    payload: {
      type: "UNKNOWN_FOOD_PHRASE",
      phrase: span.text,
      headToken: words[words.length - 1] ?? null,
      neighbors,
      suggestedHeadConceptIds: suggested,
    },
  };
}

function unknownModifiers(
  items: PhraseItem[],
  zone: Zone,
  headIndex: number
): Found[] {
  const results: Found[] = [];
  const isRunMember = (item: PhraseItem | undefined) =>
    item?.kind === "UNKNOWN" && !isFunctionWord(item);

  let index = 0;
  while (index < items.length) {
    if (!isRunMember(items[index])) {
      index += 1;
      continue;
    }
    const start = index;
    while (isRunMember(items[index + 1])) index += 1;
    const end = index;
    index += 1;

    const previous = items.slice(0, start).reverse().find(isWord);
    const next = items.slice(end + 1).find(isWord);
    if (previous?.kind !== "LEXEME" && next?.kind !== "LEXEME") continue;

    const neighbors = [previous, next]
      .filter((item): item is PhraseItem => item?.kind === "LEXEME")
      .map((item) => item.span.text);

    for (let position = start; position <= end; position += 1) {
      const item = items[position] as PhraseItem;
      const isPreHead =
        zone === "main" && headIndex >= 0 && position < headIndex;
      const following = position === end ? next : items[position + 1];
      results.push({
        key: keyOf(item.span.text),
        span: item.span,
        payload: {
          type: "UNKNOWN_MODIFIER",
          token: item.span.text,
          position:
            zone === "measurement"
              ? "MEASUREMENT"
              : isPreHead
                ? "PRE_HEAD"
                : "POST_HEAD",
          neighbors,
          suggestedRoles: suggestRoles(
            item.span.text,
            zone,
            isPreHead,
            following
          ),
        },
      });
    }
  }
  return results;
}

function lexemeAt(main: PhraseItem[], span: TextSpan): LexemeItem | undefined {
  return main.find(
    (item): item is LexemeItem =>
      item.kind === "LEXEME" &&
      item.span.start === span.start &&
      item.span.end === span.end
  );
}

function attributeInterpretations(
  main: PhraseItem[],
  candidate: ResolutionCandidate,
  context: ResolverContext
): Found[] {
  const applicable = context.ontology.applicableDefinitions(
    candidate.conceptId
  );
  const results: Found[] = [];
  const seenSpans = new Set<string>();

  for (const attribute of candidate.attributes) {
    if (!attribute.span) continue;
    const spanKey = `${attribute.span.start}:${attribute.span.end}`;
    if (seenSpans.has(spanKey)) continue;
    seenSpans.add(spanKey);

    const lexeme = lexemeAt(main, attribute.span);
    if (!lexeme) continue;
    const attributeEntries = lexeme.entryIds.flatMap((id) => {
      const entry = context.entries.get(id);
      return entry?.role === "ATTRIBUTE" && entry.attributeValueId
        ? [entry]
        : [];
    });
    const fitting = attributeEntries.filter((entry) => {
      const value = context.attributeValues.get(
        entry.attributeValueId as string
      );
      return value !== undefined && applicable.has(value.definitionId);
    });
    if (attributeEntries.length === 0 || fitting.length === 1) continue;

    results.push({
      key: `${keyOf(attribute.span.text)}|${candidate.conceptId}`,
      span: attribute.span,
      payload: {
        type: "ATTRIBUTE_INTERPRETATION",
        phrase: attribute.span.text,
        entryIds: attributeEntries.map((entry) => entry.id),
        headConceptId: candidate.conceptId,
      },
    });
  }
  return results;
}

function identityDecision(
  main: PhraseItem[],
  headIndex: number,
  candidate: ResolutionCandidate,
  raw: string,
  context: ResolverContext
): Found | null {
  const head = main[headIndex];
  const previous = main[headIndex - 1];
  if (head?.kind !== "LEXEME" || previous?.kind !== "LEXEME") return null;

  const modifierEntryIds = [
    ...new Set(
      candidate.attributes
        .filter(
          (attribute) =>
            attribute.span?.start === previous.span.start &&
            attribute.span.end === previous.span.end &&
            attribute.lexiconEntryId
        )
        .map((attribute) => attribute.lexiconEntryId as string)
    ),
  ];
  if (modifierEntryIds.length === 0) return null;

  const span: TextSpan = {
    start: previous.span.start,
    end: head.span.end,
    text: raw.slice(previous.span.start, head.span.end),
  };
  if (foodIndex(context).has(entryMatchKey(span.text))) return null;

  return {
    key: keyOf(span.text),
    span,
    payload: {
      type: "IDENTITY_DECISION",
      phrase: span.text,
      modifierEntryIds,
      headConceptId: candidate.conceptId,
      cooccurrence: 0,
    },
  };
}

function ambiguousMatch(
  main: PhraseItem[],
  headIndex: number,
  mention: SegmentResolution,
  context: ResolverContext
): Found | null {
  const head = main[headIndex];
  if (head?.kind !== "LEXEME" || mention.resolution.candidates.length < 2)
    return null;
  const foodEntries = head.entryIds.flatMap((id) => {
    const entry = context.entries.get(id);
    return entry?.role === "FOOD" && entry.conceptId ? [entry] : [];
  });
  if (new Set(foodEntries.map((entry) => entry.conceptId)).size < 2)
    return null;

  return {
    key: keyOf(head.span.text),
    span: head.span,
    payload: {
      type: "AMBIGUOUS_MATCH",
      phrase: head.span.text,
      entryIds: foodEntries.map((entry) => entry.id),
    },
  };
}

function unknownDiscoveryCovers(
  text: string,
  emitted: ReadonlyMap<string, LineDiscovery>
): boolean {
  const normalized = keyOf(text);
  if (!normalized) return false;
  for (const id of emitted.keys()) {
    if (
      id === `UNKNOWN_MODIFIER|${normalized}` ||
      id === `UNKNOWN_FOOD_PHRASE|${normalized}`
    )
      return true;
    if (
      id.startsWith("UNKNOWN_FOOD_PHRASE|") &&
      id.slice("UNKNOWN_FOOD_PHRASE|".length)
        .split(/\s+/)
        .includes(normalized)
    )
      return true;
  }
  return false;
}

/**
 * For each dangling_degree reason, the next main-zone word after the degree (what Teach should turn into a preparation).
 */
function danglingDegreeNeighbors(
  mention: SegmentResolution,
  main: PhraseItem[]
): { degree: string; neighbor: string }[] {
  const reasons = mention.resolution.candidates[0]?.reasons ?? [];
  const fixes: { degree: string; neighbor: string }[] = [];
  for (const reason of reasons) {
    const match = /^dangling_degree:(.+)$/.exec(reason);
    if (!match) continue;
    const degree = match[1]!.trim();
    if (!degree) continue;
    const degreeItem = main.find(
      (item) =>
        item.kind !== "PUNCT" &&
        item.span.text.toLowerCase() === degree.toLowerCase()
    );
    if (!degreeItem) continue;
    const neighbor = main.find(
      (item) =>
        item.kind !== "PUNCT" &&
        item.span.start >= degreeItem.span.end &&
        !isFunctionWord(item)
    );
    const neighborText = neighbor?.span.text.trim();
    if (!neighborText) continue;
    if (
      fixes.some(
        (fix) =>
          keyOf(fix.degree) === keyOf(degree) &&
          keyOf(fix.neighbor) === keyOf(neighborText)
      )
    )
      continue;
    fixes.push({ degree, neighbor: neighborText });
  }
  return fixes;
}

/**
 * NEEDS_REVIEW mentions and leftover unresolved spans (including on AUTO_RESOLVED) for the Teach queue.
 * Skips leftovers already covered by UNKNOWN_FOOD_PHRASE / UNKNOWN_MODIFIER in this pass (unless a special review reason remains).
 */
function resolutionReview(
  mention: SegmentResolution,
  context: ResolverContext,
  coveredByAmbiguity: boolean,
  emitted: ReadonlyMap<string, LineDiscovery>,
  main: PhraseItem[]
): Found | null {
  const unresolved = mention.resolution.unresolved;
  const needsReview = mention.status === "NEEDS_REVIEW";
  if (!needsReview && unresolved.length === 0) return null;
  if (coveredByAmbiguity && unresolved.length === 0) return null;

  const top = mention.resolution.candidates[0];
  const conceptId = top?.conceptId ?? null;
  const phrase =
    (conceptId
      ? context.ontology.concept(conceptId)?.canonicalName
      : null)?.trim() || mention.span.text.trim();
  if (!phrase) return null;

  const unresolvedTexts = unresolved
    .map((span) => span.text.trim())
    .filter(Boolean);
  const reasons = top?.reasons ?? [];
  const specialReason = reasons.find(
    (reason) =>
      reason.startsWith("alternative:") ||
      reason.startsWith("attribute_not_applicable:") ||
      reason.startsWith("dangling_degree:")
  );
  if (unresolvedTexts.length > 0) {
    const allCovered = unresolvedTexts.every((text) =>
      unknownDiscoveryCovers(text, emitted)
    );
    if (allCovered && !specialReason) return null;
  }

  const danglingDegrees = danglingDegreeNeighbors(mention, main);
  const reasonTag =
    unresolvedTexts.length === 0
      ? (specialReason ?? "needs_review")
      : "";
  const key = [
    keyOf(phrase),
    ...unresolvedTexts.map(keyOf).sort(),
    ...(reasonTag ? [keyOf(reasonTag)] : []),
  ].join("|");

  return {
    key,
    span: unresolved[0] ?? mention.span,
    payload: {
      type: "RESOLUTION_REVIEW",
      phrase,
      conceptId,
      mentionId: null,
      reasons: [...reasons],
      unresolved: unresolvedTexts,
      ...(danglingDegrees.length > 0 ? { danglingDegrees } : {}),
    },
  };
}

export interface ConceptDiscovery {
  key: string;
  payload: DiscoveryPayload;
}

/**
 * RELATIONSHIP_SUGGESTION discoveries for concepts whose name ends with another concept's name ("Granny Smith apple" ends with "apple"), unless the two are already related. Suggestions only: a reviewer turns them into relationships.
 *
 * @example
 * suggestRelationships(context)
 * // [{ key: "name-suffix:<granny smith apple>-><apple>", payload: { type: "RELATIONSHIP_SUGGESTION", relationshipType: "IS_A", evidence: "\"granny smith apple\" ends with \"apple\"", ... } }]
 */
export function suggestRelationships(
  context: ResolverContext,
  concepts: readonly { id: string; canonicalName: string }[],
  relationships: readonly { sourceId: string; targetId: string }[]
): ConceptDiscovery[] {
  const related = new Set(
    relationships.flatMap((edge) => [
      `${edge.sourceId}|${edge.targetId}`,
      `${edge.targetId}|${edge.sourceId}`,
    ])
  );
  const byName = new Map<string, string[]>(foodIndex(context));
  for (const concept of concepts) {
    const key = entryMatchKey(concept.canonicalName);
    const ids = byName.get(key) ?? [];
    if (!ids.includes(concept.id)) byName.set(key, [...ids, concept.id]);
  }

  const results: ConceptDiscovery[] = [];
  for (const concept of concepts) {
    const words = entryTokenKeys(concept.canonicalName).filter((token) =>
      /[\p{L}\p{N}]/u.test(token)
    );
    for (let length = words.length - 1; length >= 1; length -= 1) {
      const suffix = words.slice(-length).join(" ");
      const named = byName.get(suffix) ?? [];
      // "pepper" also names black pepper itself, so it is no evidence of a broader concept.
      if (named.includes(concept.id)) break;
      const matches = named;
      if (matches.length === 0) continue;
      const targets = matches.filter(
        (id) => !related.has(`${concept.id}|${id}`)
      );
      for (const targetId of targets) {
        results.push({
          key: `name-suffix:${concept.id}->${targetId}`,
          payload: {
            type: "RELATIONSHIP_SUGGESTION",
            sourceConceptId: concept.id,
            targetConceptId: targetId,
            relationshipType: "IS_A",
            evidence: `"${concept.canonicalName}" ends with "${suffix}"`,
          },
        });
      }
      break;
    }
  }
  return results;
}

import type { ReactNode } from "react";

import { cn } from "@peas/components";
import { splitPluralPhrase } from "@peas/parser/v2";

import { AppLink, useAppNavigation } from "../../app-navigation";
import { InlineError, type MutationAction, useMutation } from "../../shared";
import type { NoteMention } from "../../teach/mention-panel";
import type { ConceptRef, ResolutionCandidateView } from "../../teach/types";
import type { NoteIngredientLine } from "../types";

interface FoodLink {
  start: number;
  end: number;
  concept: ConceptRef;
}

interface TeachLink {
  start: number;
  end: number;
  discoveryId: string;
}

interface LinePiece {
  text: string;
  concept?: ConceptRef;
  discoveryId?: string;
}

interface FoodTokenSpan {
  start: number;
  end: number;
  text: string;
}

/**
 * Singular-normalized phrase key so "venison chops" and "venison chop" match.
 */
function foodPhraseKey(text: string): string {
  return splitPluralPhrase(text).name;
}

/**
 * Contiguous MAIN FOOD token runs (whitespace between tokens only). Splits "antelope chops or large venison chops" into two runs around "or large".
 */
export function contiguousFoodRuns(
  reference: string,
  foodTokens: readonly FoodTokenSpan[]
): FoodTokenSpan[] {
  if (foodTokens.length === 0) return [];
  const ordered = [...foodTokens].sort((a, b) => a.start - b.start);
  const runs: FoodTokenSpan[] = [];
  let runStart = ordered[0]!.start;
  let runEnd = ordered[0]!.end;
  for (let index = 1; index < ordered.length; index += 1) {
    const token = ordered[index]!;
    const between = reference.slice(runEnd, token.start);
    if (between.length > 0 && !/^\s*$/.test(between)) {
      runs.push({
        start: runStart,
        end: runEnd,
        text: reference.slice(runStart, runEnd),
      });
      runStart = token.start;
      runEnd = token.end;
      continue;
    }
    runEnd = Math.max(runEnd, token.end);
  }
  runs.push({
    start: runStart,
    end: runEnd,
    text: reference.slice(runStart, runEnd),
  });
  return runs;
}

function conceptRefForCandidate(
  mention: NoteMention,
  candidate: ResolutionCandidateView
): ConceptRef {
  if (mention.concept?.id === candidate.conceptId) return mention.concept;
  return {
    id: candidate.conceptId,
    canonicalName: candidate.conceptName,
    status: "VERIFIED",
  };
}

/**
 * Prefer an alternative candidate whose name matches this FOOD run; otherwise the mention's bound concept.
 */
function conceptForFoodRun(
  mention: NoteMention,
  runText: string
): ConceptRef | null {
  const runKey = foodPhraseKey(runText);
  if (!runKey || !mention.concept) return mention.concept;

  const alternatives = mention.candidates.filter((candidate) =>
    candidate.reasons.some((reason) => reason.startsWith("alternative:"))
  );
  if (alternatives.length >= 2) {
    const matched = alternatives.find(
      (candidate) => foodPhraseKey(candidate.conceptName) === runKey
    );
    if (matched) return conceptRefForCandidate(mention, matched);
  }

  return mention.concept;
}

/**
 * Contiguous MAIN FOOD spans for mentions that resolved to a concept (verified or proposed), clipped to the line and de-overlapped. OR alternatives with FOOD on both sides yield one link per side (not one span across "or").
 */
export function foodLinksForLine(
  reference: string,
  mentions: readonly NoteMention[]
): FoodLink[] {
  const links: FoodLink[] = [];
  for (const mention of mentions) {
    if (!mention.concept) continue;
    const foodTokens = mention.tokens.filter(
      (token) =>
        token.roles.includes("FOOD") &&
        (token.zone === "MAIN" || token.zone === undefined)
    );
    if (foodTokens.length > 0) {
      const runs = contiguousFoodRuns(
        reference,
        foodTokens.map((token) => ({
          start: Math.max(0, token.span.start),
          end: Math.min(reference.length, token.span.end),
          text: token.span.text,
        }))
      );
      for (const run of runs) {
        if (run.end <= run.start) continue;
        const concept = conceptForFoodRun(mention, run.text);
        if (!concept) continue;
        links.push({ start: run.start, end: run.end, concept });
      }
      continue;
    }

    // No FOOD tokens (e.g. FOOD_PART "juice" → "lemon juice"): prefer canonical name, else the mention's raw text.
    const name = mention.concept.canonicalName.trim();
    const nameIndex = name
      ? reference.toLowerCase().indexOf(name.toLowerCase())
      : -1;
    let start: number;
    let end: number;
    if (nameIndex >= 0) {
      start = nameIndex;
      end = nameIndex + name.length;
    } else {
      const raw = mention.rawText.trim();
      if (!raw) continue;
      const rawIndex = reference.toLowerCase().indexOf(raw.toLowerCase());
      if (rawIndex < 0) continue;
      start = rawIndex;
      end = rawIndex + raw.length;
    }
    if (end <= start) continue;
    links.push({ start, end, concept: mention.concept });
  }
  links.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: FoodLink[] = [];
  for (const link of links) {
    const previous = kept[kept.length - 1];
    if (previous && link.start < previous.end) continue;
    kept.push(link);
  }
  return kept;
}

function trimSpan(
  reference: string,
  start: number,
  end: number
): { start: number; end: number } | null {
  let nextStart = start;
  let nextEnd = end;
  while (nextStart < nextEnd && /\s/.test(reference[nextStart] ?? ""))
    nextStart += 1;
  while (nextEnd > nextStart && /\s/.test(reference[nextEnd - 1] ?? ""))
    nextEnd -= 1;
  return nextEnd > nextStart ? { start: nextStart, end: nextEnd } : null;
}

/**
 * Unresolved / unknown spans that already have an open Teach-queue discovery.
 */
export function teachLinksForLine(
  reference: string,
  mentions: readonly NoteMention[]
): TeachLink[] {
  const links: TeachLink[] = [];
  for (const mention of mentions) {
    const discoveryId = mention.openDiscoveryId?.trim();
    if (!discoveryId) continue;

    const spans =
      mention.unresolved.length > 0
        ? mention.unresolved
        : mention.tokens
            .filter((token) => token.kind === "UNKNOWN")
            .map((token) => token.span);

    if (spans.length === 0) {
      const index = mention.rawText
        ? reference.indexOf(mention.rawText)
        : -1;
      if (index >= 0)
        links.push({
          start: index,
          end: index + mention.rawText.length,
          discoveryId,
        });
      continue;
    }

    for (const span of spans) {
      const start = Math.max(0, Math.min(reference.length, span.start));
      const end = Math.min(reference.length, Math.max(start, span.end));
      if (end > start) links.push({ start, end, discoveryId });
    }
  }

  links.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: TeachLink[] = [];
  for (const link of links) {
    const previous = kept[kept.length - 1];
    if (previous && link.start < previous.end) continue;
    kept.push(link);
  }
  return kept;
}

type AnnotatedSpan =
  | { start: number; end: number; kind: "food"; concept: ConceptRef }
  | { start: number; end: number; kind: "teach"; discoveryId: string };

/** Subtract occupied intervals from a span, keeping leftover fragments. */
export function subtractIntervals(
  start: number,
  end: number,
  occupied: readonly { start: number; end: number }[]
): { start: number; end: number }[] {
  let fragments = [{ start, end }];
  for (const block of occupied) {
    const next: { start: number; end: number }[] = [];
    for (const fragment of fragments) {
      if (block.end <= fragment.start || block.start >= fragment.end) {
        next.push(fragment);
        continue;
      }
      if (block.start > fragment.start)
        next.push({ start: fragment.start, end: block.start });
      if (block.end < fragment.end)
        next.push({ start: block.end, end: fragment.end });
    }
    fragments = next;
  }
  return fragments.filter((fragment) => fragment.end > fragment.start);
}

/**
 * Splits a line into plain text, linked foods (including proposed/unapproved), and red Teach-queue phrases.
 * When a Teach span overlaps a resolved food (e.g. “dry mustard” vs linked “mustard”), the leftover unapproved part stays a Teach link.
 *
 * @example
 * linkedLinePieces("1 tsp salt", mentions) // [{ text: "1 tsp " }, { text: "salt", concept }]
 */
export function linkedLinePieces(
  reference: string,
  mentions: readonly NoteMention[]
): LinePiece[] {
  const food = foodLinksForLine(reference, mentions).map(
    (link): AnnotatedSpan => ({
      start: link.start,
      end: link.end,
      kind: "food",
      concept: link.concept,
    })
  );
  const occupied = food.map((span) => ({
    start: span.start,
    end: span.end,
  }));

  const teach: AnnotatedSpan[] = [];
  for (const link of teachLinksForLine(reference, mentions)) {
    for (const fragment of subtractIntervals(
      link.start,
      link.end,
      occupied
    )) {
      const trimmed = trimSpan(reference, fragment.start, fragment.end);
      if (!trimmed) continue;
      teach.push({
        start: trimmed.start,
        end: trimmed.end,
        kind: "teach",
        discoveryId: link.discoveryId,
      });
    }
  }

  const spans: AnnotatedSpan[] = [...food, ...teach];
  spans.sort((a, b) => a.start - b.start || b.end - a.end);

  if (spans.length === 0) return [{ text: reference }];

  const pieces: LinePiece[] = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start > cursor)
      pieces.push({ text: reference.slice(cursor, span.start) });
    const text = reference.slice(span.start, span.end);
    if (span.kind === "food")
      pieces.push({ text, concept: span.concept });
    else pieces.push({ text, discoveryId: span.discoveryId });
    cursor = span.end;
  }
  if (cursor < reference.length)
    pieces.push({ text: reference.slice(cursor) });
  return pieces;
}

export type EnsureGrammarReview = MutationAction<
  [lineId: string],
  { discoveryId: string | null }
>;

/**
 * Ingredient line with matched food words linked inline. Unresolved phrases that already have a Teach queue item render in red and link there; parse failures open grammar review.
 */
export function NoteIngredientLineDisplay({
  line,
  onEnsureGrammarReview,
}: {
  line: NoteIngredientLine;
  onEnsureGrammarReview?: EnsureGrammarReview;
}): ReactNode {
  const { push } = useAppNavigation();
  const ensure = useMutation(onEnsureGrammarReview);
  const hasError = line.parseStatus === "COMPLETED_WITH_ERROR";
  const isPending = line.parseStatus === "AWAITING_PARSING";
  const pieces = linkedLinePieces(line.reference, line.mentions);
  const hasTeachLink = pieces.some((piece) => piece.discoveryId);
  const canOpenTeach = hasError && Boolean(onEnsureGrammarReview);

  async function openGrammarReview(): Promise<void> {
    if (!onEnsureGrammarReview) return;
    const result = await ensure.run(line.id);
    if (result.success && result.data?.discoveryId)
      push(`/teach/${result.data.discoveryId}`);
  }

  return (
    <li
      className={cn(
        "flex flex-col gap-0.5 py-0.5",
        !line.isActive && "opacity-60"
      )}
    >
      {canOpenTeach && !hasTeachLink ? (
        <button
          type="button"
          className={cn(
            "min-w-0 text-left text-error-700 underline decoration-wavy decoration-error-400 underline-offset-2 hover:text-error-900",
            ensure.isPending && "opacity-70"
          )}
          title="Could not be parsed — open in Teach"
          disabled={ensure.isPending}
          onClick={() => {
            void openGrammarReview();
          }}
        >
          {line.reference}
          <span className="sr-only">
            {ensure.isPending
              ? " (opening in Teach)"
              : " (could not be parsed; open in Teach)"}
          </span>
        </button>
      ) : (
        <span
          className={cn(
            "min-w-0",
            hasError &&
              !hasTeachLink &&
              "text-error-700 underline decoration-wavy decoration-error-400",
            isPending && "italic text-greyscale-600"
          )}
          title={
            hasError && !hasTeachLink
              ? "This line could not be parsed"
              : isPending
                ? "Waiting to be parsed"
                : undefined
          }
        >
          {pieces.map((piece, index) =>
            piece.concept ? (
              <AppLink
                key={`${piece.concept.id}-${index}`}
                href={`/ingredients?id=${encodeURIComponent(piece.concept.id)}`}
                className="text-primary underline underline-offset-2"
              >
                {piece.text}
              </AppLink>
            ) : piece.discoveryId ? (
              <AppLink
                key={`${piece.discoveryId}-${index}`}
                href={`/teach/${encodeURIComponent(piece.discoveryId)}`}
                className="text-error-700 underline decoration-wavy decoration-error-400 underline-offset-2 hover:text-error-900"
              >
                {piece.text}
                <span className="sr-only"> (needs teaching; open in Teach)</span>
              </AppLink>
            ) : (
              <span key={`text-${index}`}>{piece.text}</span>
            )
          )}
          {hasError && !hasTeachLink ? (
            <span className="sr-only"> (could not be parsed)</span>
          ) : null}
          {isPending ? (
            <span className="sr-only"> (waiting to be parsed)</span>
          ) : null}
        </span>
      )}
      <InlineError message={ensure.error} />
    </li>
  );
}

/** Serialize ingredient blocks for the edit textarea: lines within a block joined by newlines, blocks separated by a blank line. */
export function serializeIngredientBlocks(
  blocks: readonly { lines: readonly NoteIngredientLine[] }[]
): string {
  return blocks
    .map((block) =>
      block.lines
        .filter(
          (line) => line.isActive || line.lineKind === "SECTION_HEADING"
        )
        .map((line) => line.reference)
        .join("\n")
    )
    .filter((block) => block.length > 0)
    .join("\n\n");
}

/** Serialize instruction lines for the edit textarea (one step per line). */
export function serializeInstructionLines(
  instructions: readonly { text: string; isActive: boolean; lineKind?: string }[]
): string {
  return instructions
    .filter(
      (instruction) =>
        instruction.isActive || instruction.lineKind === "SECTION_HEADING"
    )
    .map((instruction) => instruction.text)
    .join("\n");
}

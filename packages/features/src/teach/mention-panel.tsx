import {
  type IngredientCurationActions,
  MentionAnnotator,
} from "./mention-annotator";
import { MentionDetails, MentionStatusBadge } from "./mention-details";
import type {
  ApplyDecisionResult,
  ConceptRef,
  DecisionPayload,
  MentionStatus,
  PreviewDecision,
  ResolutionCandidateView,
  ResolutionView,
  SearchConcepts,
  SyntaxToken,
  TeachVocabulary,
  TextSpan,
} from "./types";

import { type ReactNode, useState } from "react";

import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  cn,
} from "@peas/components";
import { ChevronDown } from "lucide-react";

import { AppLink } from "../app-navigation";
import { type MutationAction, useMutation } from "../shared";

/** A stored v2 mention, as the note page shows it. */
export interface NoteMention {
  id: string;
  segmentIndex: number;
  rawText: string;
  status: MentionStatus;
  concept: ConceptRef | null;
  quantity: string | null;
  verified: boolean;
  summary: ResolutionView;
  tokens: SyntaxToken[];
  candidates: ResolutionCandidateView[];
  unresolved: TextSpan[];
  /** Open Teach-queue discovery for this mention, when one exists. */
  openDiscoveryId?: string | null;
}

export interface MentionCorrectionActions {
  onCorrectMention?: MutationAction<
    [payload: DecisionPayload, discoveryId: string | null],
    ApplyDecisionResult
  >;
  onSearchConcepts?: SearchConcepts;
  onPreviewDecision?: PreviewDecision;
  /** Full ingredient card actions for Existing / Create new in the annotator. */
  ingredientCuration?: IngredientCurationActions;
  /** Attribute / preparation / degree keys for lexicon labeling. */
  vocabulary?: TeachVocabulary | null;
}

function needsTeaching(status: MentionStatus): boolean {
  return status === "UNRESOLVED" || status === "NEEDS_REVIEW";
}

/**
 * Initial word selection: only unknown/unresolved spans. Never pre-select a resolved ingredient or the whole line.
 */
export function defaultTeachPhrase(mention: NoteMention): string {
  if (mention.unresolved.length === 1) {
    const only = mention.unresolved[0]?.text.trim();
    if (only) return only;
  }
  if (mention.unresolved.length > 1) {
    // Keep one span intact (commas/punctuation) so the annotator can match it on the line.
    const longest = [...mention.unresolved].sort(
      (a, b) => b.text.length - a.text.length
    )[0];
    if (longest?.text.trim()) return longest.text.trim();
  }
  const unknowns = mention.tokens.filter((token) => token.kind === "UNKNOWN");
  if (unknowns.length === 0) return "";
  const start = Math.min(...unknowns.map((token) => token.span.start));
  const end = Math.max(...unknowns.map((token) => token.span.end));
  const between = mention.tokens.filter(
    (token) => token.span.start >= start && token.span.end <= end
  );
  if (between.some((token) => token.kind !== "UNKNOWN")) return "";
  return mention.rawText.slice(start, end).trim();
}

/**
 * Adjacent FOOD token before an unresolved span, when the head concept is known —
 * used to suggest PART_OF when creating "thyme leaves" after thyme.
 */
export function suggestedParentFromMention(
  mention: NoteMention
): ConceptRef | null {
  if (!mention.concept) return null;
  const hasUnresolvedAfterFood = mention.tokens.some(
    (token, index) =>
      token.roles.includes("FOOD") &&
      mention.tokens
        .slice(index + 1)
        .some(
          (later) =>
            later.kind === "UNKNOWN" ||
            mention.unresolved.some(
              (span) =>
                span.start === later.span.start && span.end === later.span.end
            )
        )
  );
  if (hasUnresolvedAfterFood || mention.unresolved.length > 0)
    return mention.concept;
  return null;
}

/**
 * The v2 reading of a line. Curators can teach any mention; unresolved ones
 * open the annotator by default.
 */
export function MentionPanel({
  lineText,
  mentions,
  onCorrectMention,
  onSearchConcepts,
  onPreviewDecision,
  ingredientCuration,
  vocabulary = null,
}: {
  lineText: string;
  mentions: NoteMention[];
} & MentionCorrectionActions): ReactNode {
  if (mentions.length === 0) return null;
  return (
    <ul
      className="flex flex-col gap-1"
      aria-label={`Peas reading of "${lineText}"`}
    >
      {mentions.map((mention) => (
        <MentionRow
          key={mention.id}
          lineText={lineText}
          mention={mention}
          onCorrectMention={onCorrectMention}
          onSearchConcepts={onSearchConcepts}
          onPreviewDecision={onPreviewDecision}
          ingredientCuration={ingredientCuration}
          vocabulary={vocabulary}
        />
      ))}
    </ul>
  );
}

function MentionRow({
  lineText,
  mention,
  onCorrectMention,
  onSearchConcepts,
  onPreviewDecision,
  ingredientCuration,
  vocabulary,
}: {
  lineText: string;
  mention: NoteMention;
} & MentionCorrectionActions): ReactNode {
  // Keep rows collapsed by default so a note with many unresolved mentions doesn't leave a short Instructions card stranded above a huge empty viewport.
  const [isOpen, setIsOpen] = useState(false);
  const [isTeaching, setIsTeaching] = useState(false);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [lastDecisionId, setLastDecisionId] = useState<string | null>(null);
  const canTeach = Boolean(onCorrectMention && onSearchConcepts);
  const revert = useMutation(onCorrectMention);
  const teachNeeded = needsTeaching(mention.status);

  return (
    <li
      className={cn(
        "rounded-md border bg-white text-sm",
        teachNeeded
          ? "border-amber-300"
          : "border-greyscale-200"
      )}
    >
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger className="flex w-full items-center gap-2 px-2 py-1 text-left">
          <MentionStatusBadge status={mention.status} />
          <span className="flex-1 truncate">
            <span className="sr-only">Peas reads this as </span>
            {mention.summary.text}
          </span>
          {mention.concept ? (
            <span className="hidden max-w-[10rem] truncate text-xs text-greyscale-600 sm:inline">
              {mention.concept.canonicalName}
            </span>
          ) : null}
          <ChevronDown
            className={isOpen ? "h-4 w-4 rotate-180" : "h-4 w-4"}
            aria-hidden="true"
          />
          <span className="sr-only">
            {isOpen ? "Hide details" : "Show details"}
          </span>
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-3 border-t border-greyscale-200 p-2">
          <MentionDetails
            lineText={lineText}
            tokens={mention.tokens}
            quantity={mention.quantity}
            summary={mention.summary}
            candidates={mention.candidates}
            unresolved={mention.unresolved}
            onPickCandidate={
              canTeach
                ? (candidate) => {
                    void (async () => {
                      const result = await onCorrectMention!(
                        {
                          type: "CORRECT_MENTION",
                          mentionId: mention.id,
                          conceptId: candidate.conceptId,
                          attributeValueIds: [],
                        },
                        null
                      );
                      if (result.success) {
                        setConfirmation(
                          result.data?.summary ??
                            `Assigned ${candidate.conceptName}`
                        );
                        setLastDecisionId(result.data?.decisionId ?? null);
                      }
                    })();
                  }
                : undefined
            }
          />
          {confirmation ? (
            <div className="flex flex-wrap items-center gap-2">
              <p role="status" className="text-success-900">
                {confirmation}
              </p>
              {lastDecisionId && onCorrectMention ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={revert.isPending}
                  onClick={() => {
                    void (async () => {
                      const result = await revert.run(
                        { type: "REVERT", decisionId: lastDecisionId },
                        null
                      );
                      if (result.success) {
                        setConfirmation(result.data?.summary ?? "Reverted");
                        setLastDecisionId(null);
                      }
                    })();
                  }}
                >
                  Undo
                </Button>
              ) : null}
            </div>
          ) : null}
          {canTeach ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={isTeaching ? "secondary" : "outline"}
                onClick={() => setIsTeaching((open) => !open)}
              >
                {isTeaching ? "Hide teach" : "Teach this line"}
              </Button>
              {mention.concept ? (
                <AppLink
                  href={`/ingredients?id=${mention.concept.id}`}
                  className="self-center text-sm text-primary-700 underline"
                >
                  Open ingredient
                </AppLink>
              ) : null}
            </div>
          ) : null}
          {canTeach && isTeaching ? (
            <MentionAnnotator
              lineText={lineText}
              mentionId={mention.id}
              initialSelectedText={defaultTeachPhrase(mention)}
              suggestedParent={suggestedParentFromMention(mention)}
              tokens={mention.tokens}
              vocabulary={vocabulary ?? null}
              onApplyDecision={onCorrectMention!}
              onSearchConcepts={onSearchConcepts!}
              onPreviewDecision={onPreviewDecision}
              ingredientCuration={ingredientCuration}
              onDone={(summary, decisionId) => {
                setConfirmation(summary);
                setLastDecisionId(decisionId ?? null);
                setIsTeaching(false);
              }}
            />
          ) : null}
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

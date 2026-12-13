import { ConceptPicker } from "./concept-picker";
import { rolePillClassName } from "./highlighted-line";
import { useImpactConfirmation } from "./impact-confirmation";
import type {
  ApplyDecisionResult,
  ConceptRef,
  DecisionPayload,
  PreviewDecision,
  SearchConcepts,
  SyntaxToken,
  TeachVocabulary,
} from "./types";

import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import { Button, Input, Label, cn } from "@peas/components";

import {
  type CheckIngredientName,
  type DeleteIngredient,
  IngredientCard,
  type SaveIngredient,
} from "../ingredients/components/ingredient-card";
import type { SearchIngredients } from "../ingredients/components/ingredient-picker";
import type {
  IngredientCreateInput,
  IngredientDetail,
} from "../ingredients/types";
import { InlineError, type MutationAction, useMutation } from "../shared";

export type LoadIngredient = (
  id: string
) => Promise<IngredientDetail | null>;

export type CreateIngredientForAnnotator = (
  input: IngredientCreateInput
) => Promise<IngredientDetail | null>;

/** Catalog card actions for Existing / Create-new in the annotator. */
export interface IngredientCurationActions {
  onLoadIngredient?: LoadIngredient;
  onSaveIngredient?: SaveIngredient;
  onDeleteIngredient?: DeleteIngredient;
  onCreateIngredient?: CreateIngredientForAnnotator;
  onSearchIngredients?: SearchIngredients;
  onCheckName?: CheckIngredientName;
  categoryOptions?: string[];
}

export interface AnnotatorWord {
  index: number;
  start: number;
  end: number;
  text: string;
  /** False for whitespace/punctuation separators. */
  selectable: boolean;
}

type LexiconKind =
  | "FOOD"
  | "ATTRIBUTE"
  | "PREPARATION"
  | "DEGREE"
  | "MEASUREMENT_MODIFIER"
  | "INSTRUCTION"
  | "COMMENT";

type RelationshipType = "IS_A" | "PART_OF" | "DERIVED_FROM" | "PROCESSED_FROM";

const RELATIONSHIP_TYPES: RelationshipType[] = [
  "IS_A",
  "PART_OF",
  "DERIVED_FROM",
  "PROCESSED_FROM",
];

const RELATIONSHIP_LABELS: Record<RelationshipType, string> = {
  IS_A: "is a kind of",
  PART_OF: "is part of",
  DERIVED_FROM: "is made from",
  PROCESSED_FROM: "is processed from",
};

/** Primary fork: ingredient identity vs something that modifies an ingredient. */
const PRIMARY_ACTIONS: {
  kind: "FOOD" | "MODIFIER" | "COMMENT";
  label: string;
  hint: string;
}[] = [
  {
    kind: "FOOD",
    label: "Ingredient",
    hint: "Names the ingredient or a part of it",
  },
  {
    kind: "MODIFIER",
    label: "Modifies ingredient",
    hint: "Attribute, preparation, degree, …",
  },
  {
    kind: "COMMENT",
    label: "Comment",
    hint: "Aside / parenthetical; leave out of reading",
  },
];

const MODIFIER_ACTIONS: {
  kind: Exclude<LexiconKind, "FOOD" | "COMMENT">;
  label: string;
  hint: string;
}[] = [
  { kind: "ATTRIBUTE", label: "Attribute", hint: "boneless, fresh, …" },
  { kind: "PREPARATION", label: "Preparation", hint: "chopped, diced, …" },
  { kind: "DEGREE", label: "Degree", hint: "finely, lightly, …" },
  {
    kind: "MEASUREMENT_MODIFIER",
    label: "Measure mod",
    hint: "heaping, packed, …",
  },
  { kind: "INSTRUCTION", label: "Instruction", hint: "divided, optional, …" },
];

/**
 * Split a line into selectable words and non-selectable separators, preserving
 * character offsets so the selection maps back to teach phrases.
 */
export function tokenizeLine(lineText: string): AnnotatorWord[] {
  const words: AnnotatorWord[] = [];
  // Keep hyphenated food words (extra-virgin) as one chip; avoid `-` ranges in classes.
  const pattern = /(\s+|[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]+)/gu;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(lineText)) !== null) {
    const text = match[0] ?? "";
    const start = match.index;
    const end = start + text.length;
    const selectable = /^[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*$/u.test(text);
    words.push({ index, start, end, text, selectable });
    index += 1;
  }
  return words;
}

export interface MentionAnnotatorProps {
  lineText: string;
  mentionId: string;
  /** Pre-select unknown/unresolved spans when present; never resolved food. */
  initialSelectedText?: string;
  /** Adjacent food head to suggest as PART_OF parent when creating a part. */
  suggestedParent?: ConceptRef | null;
  /** Current parse roles for this mention (tints the selectable word chips). */
  tokens?: SyntaxToken[];
  vocabulary: TeachVocabulary | null;
  onApplyDecision: MutationAction<
    [payload: DecisionPayload, discoveryId: string | null],
    ApplyDecisionResult
  >;
  onSearchConcepts: SearchConcepts;
  onPreviewDecision?: PreviewDecision;
  /** Full ingredient card: load/save/create/search for Existing and Create new. */
  ingredientCuration?: IngredientCurationActions;
  onDone?: (summary: string, decisionId?: string | null) => void;
}

/**
 * Word-level labeling: select words, choose Ingredient vs Modifies ingredient (or Comment),
 * then fill the matching fields. Creating an ingredient starts it in Ingredients needs review.
 */
export function MentionAnnotator({
  lineText,
  mentionId,
  initialSelectedText,
  suggestedParent = null,
  tokens = [],
  vocabulary,
  onApplyDecision,
  onSearchConcepts,
  onPreviewDecision,
  ingredientCuration,
  onDone,
}: MentionAnnotatorProps): ReactNode {
  const words = useMemo(() => tokenizeLine(lineText), [lineText]);
  const [selected, setSelected] = useState<Set<number>>(() =>
    initialSelection(words, initialSelectedText)
  );
  const [fork, setFork] = useState<"FOOD" | "MODIFIER" | "COMMENT" | null>(null);
  const [kind, setKind] = useState<LexiconKind | null>(null);
  const [flagForGrammarReview, setFlagForGrammarReview] = useState(false);
  const [concept, setConcept] = useState<ConceptRef | null>(null);
  const [createNew, setCreateNew] = useState(false);
  const [canonicalName, setCanonicalName] = useState("");
  const [relationshipType, setRelationshipType] = useState<
    RelationshipType | ""
  >("");
  const [relatedConcept, setRelatedConcept] = useState<ConceptRef | null>(null);
  const [relatedCreateName, setRelatedCreateName] = useState("");
  /** Typed related-food text before blur/Enter commits it (Save must still see it). */
  const [relatedDraft, setRelatedDraft] = useState("");
  const [attributeValueId, setAttributeValueId] = useState("");
  const [definitionId, setDefinitionId] = useState("");
  const [createNewDefinition, setCreateNewDefinition] = useState(false);
  const [newDefinitionKey, setNewDefinitionKey] = useState("");
  const [newDefinitionName, setNewDefinitionName] = useState("");
  const [newKey, setNewKey] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [preparationId, setPreparationId] = useState("");
  const [valueKey, setValueKey] = useState("");

  const apply = useMutation(onApplyDecision);
  const impact = useImpactConfirmation(onPreviewDecision);
  const phrase = selectedPhrase(words, selected);
  const phraseText = phrase?.text ?? "";
  const removableEntries = useMemo(
    () => (phrase ? lexiconEntriesCovering(phrase, tokens) : []),
    [phrase, tokens]
  );
  const [isAutoLinking, setIsAutoLinking] = useState(false);
  const autoLinkedKeyRef = useRef<string | null>(null);

  const resetAfterSave = useCallback(() => {
    setSelected(new Set());
    setFork(null);
    setKind(null);
    setConcept(null);
    setCreateNew(false);
    setRelationshipType("");
    setRelatedConcept(null);
    setRelatedCreateName("");
    setRelatedDraft("");
  }, []);

  /** Link this mention to a catalog ingredient and teach the phrase for future parses. */
  const linkToIngredient = useCallback(
    async (conceptRef: ConceptRef, teachPhrase: string) => {
      const payload: DecisionPayload = {
        type: "CORRECT_MENTION",
        mentionId,
        conceptId: conceptRef.id,
        attributeValueIds: [],
        teachPhrase,
      };
      if (!(await impact.confirm(payload))) return false;
      const result = await apply.run(payload, null);
      if (!result.success) return false;
      if (conceptRef.status !== "VERIFIED") {
        await onApplyDecision(
          { type: "APPROVE_CONCEPT", conceptId: conceptRef.id },
          null
        );
      }
      onDone?.(result.data?.summary ?? "Linked", result.data?.decisionId);
      resetAfterSave();
      return true;
    },
    [apply, impact, mentionId, onApplyDecision, onDone, resetAfterSave]
  );

  // Keep the draft name aligned with the current word selection while creating.
  useEffect(() => {
    if (kind !== "FOOD" || !createNew || !phraseText) return;
    setCanonicalName(phraseText.toLowerCase());
  }, [kind, createNew, phraseText]);

  // Exact catalog match → link the mention (and teach the phrase) without an extra Save.
  useEffect(() => {
    if (kind !== "FOOD" || createNew || !concept || !phraseText.trim()) return;
    if (
      concept.canonicalName.toLowerCase() !== phraseText.trim().toLowerCase()
    )
      return;
    const key = `${mentionId}:${phraseText.trim().toLowerCase()}:${concept.id}`;
    if (autoLinkedKeyRef.current === key) return;
    autoLinkedKeyRef.current = key;
    let cancelled = false;
    setIsAutoLinking(true);
    void linkToIngredient(concept, phraseText.trim()).then((ok) => {
      if (cancelled) return;
      if (!ok) autoLinkedKeyRef.current = null;
      setIsAutoLinking(false);
    });
    return () => {
      cancelled = true;
    };
  }, [kind, createNew, concept, phraseText, mentionId, linkToIngredient]);

  function pickFork(next: "FOOD" | "MODIFIER" | "COMMENT") {
    setFork(next);
    setKind(next === "FOOD" ? "FOOD" : next === "COMMENT" ? "COMMENT" : null);
    setFlagForGrammarReview(false);
    if (!phrase) return;
    const key = toValueKey(phrase.text);
    setCanonicalName(phrase.text.toLowerCase());
    setValueKey(key);
    setNewKey(key);
    setNewLabel(phrase.text);
    if (next === "FOOD") {
      // Prefer Existing so the ingredient card can load; Create new is for true unknowns / parts.
      if (suggestedParent) {
        setCreateNew(true);
        setRelationshipType("PART_OF");
        setRelatedConcept(suggestedParent);
        setRelatedCreateName("");
        setRelatedDraft("");
      } else {
        setCreateNew(false);
        setConcept(null);
        setRelationshipType("");
        setRelatedConcept(null);
        setRelatedCreateName("");
        setRelatedDraft("");
      }
    } else {
      setRelationshipType("");
      setRelatedConcept(null);
      setRelatedCreateName("");
      setRelatedDraft("");
      setCreateNew(false);
    }
  }

  function pickKind(next: LexiconKind) {
    setKind(next);
    if (!phrase) return;
    const key = toValueKey(phrase.text);
    setCanonicalName(phrase.text.toLowerCase());
    setValueKey(key);
    setNewKey(key);
    setNewLabel(phrase.text);
    if (next === "ATTRIBUTE" && vocabulary) {
      const match = vocabulary.attributeValues.find(
        (value) =>
          value.label.toLowerCase() === phrase.text.toLowerCase() ||
          value.key === key
      );
      setAttributeValueId(match?.id ?? "");
      setDefinitionId(
        match?.definitionId ?? vocabulary.definitions[0]?.id ?? ""
      );
      setCreateNewDefinition(vocabulary.definitions.length === 0);
      setNewDefinitionKey("");
      setNewDefinitionName("");
      setCreateNew(!match);
    } else if (next === "PREPARATION" && vocabulary) {
      const match = vocabulary.preparations.find(
        (value) =>
          value.label.toLowerCase() === phrase.text.toLowerCase() ||
          phrase.text.toLowerCase().startsWith(value.key)
      );
      setPreparationId(match?.id ?? "");
      setCreateNew(!match);
    } else if (next === "FOOD" || next === "COMMENT") {
      setCreateNew(next === "FOOD");
    } else {
      const known =
        next === "DEGREE"
          ? vocabulary?.degreeKeys
          : next === "MEASUREMENT_MODIFIER"
            ? vocabulary?.measurementModifierKeys
            : vocabulary?.instructionKeys;
      setCreateNew(!(known ?? []).includes(key));
    }
  }

  async function save() {
    if (!phrase || !kind) return;
    if (
      kind === "FOOD" &&
      concept &&
      !createNew &&
      concept.canonicalName.toLowerCase() === phrase.text.trim().toLowerCase()
    ) {
      await linkToIngredient(concept, phrase.text.trim());
      return;
    }
    const payload = buildPayload({
      kind,
      phrase: phrase.text,
      mentionId,
      concept,
      createNew,
      canonicalName: (canonicalName.trim() || phrase.text).toLowerCase(),
      relationshipType,
      relatedConcept,
      relatedCreateName: (
        relatedCreateName.trim() || relatedDraft.trim()
      ).toLowerCase(),
      attributeValueId,
      definitionId,
      createNewDefinition,
      newDefinitionKey: newDefinitionKey.trim(),
      newDefinitionName: newDefinitionName.trim(),
      newKey: newKey.trim() || toValueKey(phrase.text),
      newLabel: newLabel.trim() || phrase.text,
      preparationId,
      valueKey: valueKey.trim() || toValueKey(phrase.text),
      flagForGrammarReview,
    });
    if (!payload) return;
    if (!(await impact.confirm(payload))) return;
    const result = await apply.run(payload, null);
    if (result.success) {
      // Teaching a proposed catalog ingredient from the note also approves it.
      if (
        payload.type === "CORRECT_MENTION" &&
        payload.conceptId &&
        concept?.status !== "VERIFIED"
      ) {
        await onApplyDecision(
          { type: "APPROVE_CONCEPT", conceptId: payload.conceptId },
          null
        );
      }
      onDone?.(result.data?.summary ?? "Saved", result.data?.decisionId);
      resetAfterSave();
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-md bg-greyscale-50 p-2">
      <p className="text-xs font-medium text-greyscale-700">
        Select the words that belong together, then choose what they are.
      </p>
      <div
        role="group"
        aria-label="Select words in this ingredient line"
        className="flex flex-wrap items-center gap-1 rounded-md bg-white p-2 ring-1 ring-greyscale-200"
      >
        {words.map((word) => {
          const covering = tokenCovering(word, tokens);
          const pillClass = covering
            ? rolePillClassName(covering.roles, covering.kind)
            : undefined;
          return word.selectable ? (
            <button
              key={word.index}
              type="button"
              aria-pressed={selected.has(word.index)}
              className={cn(
                "rounded px-1.5 py-0.5 text-sm font-medium transition-colors",
                selected.has(word.index)
                  ? "bg-greyscale-900 text-white"
                  : pillClass
                    ? cn(pillClass, "hover:opacity-90")
                    : "bg-greyscale-100 text-greyscale-900 hover:bg-greyscale-200"
              )}
              onClick={() =>
                setSelected((current) =>
                  toggleContiguous(words, current, word.index)
                )
              }
            >
              {word.text}
            </button>
          ) : (
            <span key={word.index} className="text-sm text-greyscale-500">
              {word.text}
            </span>
          );
        })}
      </div>

      {phrase ? (
        <p className="text-sm text-greyscale-800">
          Selected: <span className="font-medium">&quot;{phrase.text}&quot;</span>
          <button
            type="button"
            className="ml-2 text-xs text-greyscale-600 underline"
            onClick={() => {
              setSelected(new Set());
              setFork(null);
              setKind(null);
            }}
          >
            Clear
          </button>
        </p>
      ) : (
        <p className="text-sm text-greyscale-600">Click words to select them.</p>
      )}

      {phrase && removableEntries.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-greyscale-700">
            Taught as{" "}
            {removableEntries
              .map((entry) => entry.role.toLowerCase().replace(/_/g, " "))
              .join(", ")}
            .
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={apply.isPending || impact.isChecking}
            onClick={() => {
              void (async () => {
                for (const entry of removableEntries) {
                  const payload: DecisionPayload = {
                    type: "RETIRE_ENTRY",
                    entryId: entry.entryId,
                  };
                  if (!(await impact.confirm(payload))) return;
                  const result = await apply.run(payload, null);
                  if (!result.success) return;
                  onDone?.(
                    result.data?.summary ?? `Deleted “${entry.text}”`,
                    result.data?.decisionId
                  );
                }
                resetAfterSave();
              })();
            }}
          >
            {removableEntries.length === 1
              ? "Delete from lexicon"
              : `Delete ${removableEntries.length} from lexicon`}
          </Button>
        </div>
      ) : null}

      <div
        role="group"
        aria-label="What is the selection"
        className="flex flex-wrap gap-1"
      >
        {PRIMARY_ACTIONS.map((action) => (
          <button
            key={action.kind}
            type="button"
            disabled={!phrase}
            title={action.hint}
            aria-pressed={fork === action.kind}
            className={cn(
              "rounded-md px-2 py-1 text-xs font-medium disabled:opacity-40",
              fork === action.kind
                ? "bg-greyscale-900 text-white"
                : "bg-white text-greyscale-800 ring-1 ring-greyscale-200 hover:bg-greyscale-100"
            )}
            onClick={() => pickFork(action.kind)}
          >
            {action.label}
          </button>
        ))}
      </div>

      {fork === "MODIFIER" && phrase ? (
        <div
          role="group"
          aria-label="How it modifies the ingredient"
          className="flex flex-wrap gap-1"
        >
          {MODIFIER_ACTIONS.map((action) => (
            <button
              key={action.kind}
              type="button"
              title={action.hint}
              aria-pressed={kind === action.kind}
              className={cn(
                "rounded-md px-2 py-1 text-xs font-medium",
                kind === action.kind
                  ? "bg-greyscale-900 text-white"
                  : "bg-white text-greyscale-800 ring-1 ring-greyscale-200 hover:bg-greyscale-100"
              )}
              onClick={() => pickKind(action.kind)}
            >
              {action.label}
            </button>
          ))}
        </div>
      ) : null}

      {kind && phrase ? (
        <div className="flex flex-col gap-2 border-t border-greyscale-200 pt-2">
          {kind === "FOOD" && isAutoLinking ? (
            <p className="text-sm text-greyscale-700" role="status">
              Linking “{phrase.text}” to the matching ingredient…
            </p>
          ) : null}
          {kind === "FOOD" && !isAutoLinking ? (
            <FoodFields
              phrase={phrase.text}
              concept={concept}
              onConceptChange={setConcept}
              onSearch={onSearchConcepts}
              ingredientCuration={ingredientCuration}
              createNew={createNew}
              onCreateNewChange={setCreateNew}
              canonicalName={canonicalName}
              onCanonicalNameChange={setCanonicalName}
              relationshipType={relationshipType}
              onRelationshipTypeChange={setRelationshipType}
              relatedConcept={relatedConcept}
              onRelatedConceptChange={(value) => {
                setRelatedConcept(value);
                if (value) {
                  setRelatedCreateName("");
                  setRelatedDraft("");
                }
              }}
              relatedCreateName={relatedCreateName}
              onRelatedCreateNameChange={(value) => {
                setRelatedCreateName(value);
                if (value.trim()) {
                  setRelatedConcept(null);
                  setRelatedDraft("");
                }
              }}
              relatedDraft={relatedDraft}
              onRelatedDraftChange={setRelatedDraft}
            />
          ) : null}
          {kind === "COMMENT" ? (
            <div className="space-y-3">
              <p className="text-sm text-greyscale-700">
                “{phrase.text}” will be treated as a comment and left out of the
                reading.
              </p>
              <label className="flex items-start gap-2 text-sm text-greyscale-800">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={flagForGrammarReview}
                  onChange={(event) =>
                    setFlagForGrammarReview(event.target.checked)
                  }
                />
                <span>Flag for grammar review</span>
              </label>
            </div>
          ) : null}
          {kind === "ATTRIBUTE" ? (
            <AttributeFields
              vocabulary={vocabulary}
              createNew={createNew}
              onCreateNewChange={setCreateNew}
              attributeValueId={attributeValueId}
              onAttributeValueIdChange={setAttributeValueId}
              definitionId={definitionId}
              onDefinitionIdChange={setDefinitionId}
              createNewDefinition={createNewDefinition}
              onCreateNewDefinitionChange={setCreateNewDefinition}
              newDefinitionKey={newDefinitionKey}
              onNewDefinitionKeyChange={setNewDefinitionKey}
              newDefinitionName={newDefinitionName}
              onNewDefinitionNameChange={setNewDefinitionName}
              newKey={newKey}
              onNewKeyChange={setNewKey}
              newLabel={newLabel}
              onNewLabelChange={setNewLabel}
            />
          ) : null}
          {kind === "PREPARATION" ? (
            <PreparationFields
              vocabulary={vocabulary}
              createNew={createNew}
              onCreateNewChange={setCreateNew}
              preparationId={preparationId}
              onPreparationIdChange={setPreparationId}
              newKey={newKey}
              onNewKeyChange={setNewKey}
              newLabel={newLabel}
              onNewLabelChange={setNewLabel}
            />
          ) : null}
          {kind === "DEGREE" ||
          kind === "MEASUREMENT_MODIFIER" ||
          kind === "INSTRUCTION" ? (
            <ValueKeyFields
              kind={kind}
              vocabulary={vocabulary}
              createNew={createNew}
              onCreateNewChange={setCreateNew}
              valueKey={valueKey}
              onChange={setValueKey}
            />
          ) : null}
          {!isAutoLinking ? (
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                disabled={
                  apply.isPending ||
                  impact.isChecking ||
                  !canSave({
                    kind,
                    concept,
                    createNew,
                    canonicalName,
                    relationshipType,
                    relatedConcept,
                    relatedCreateName:
                      relatedCreateName.trim() || relatedDraft.trim(),
                    attributeValueId,
                    definitionId,
                    createNewDefinition,
                    newDefinitionKey,
                    newDefinitionName,
                    newKey,
                    newLabel,
                    preparationId,
                    valueKey,
                  })
                }
                onClick={() => {
                  void save();
                }}
              >
                {apply.isPending || impact.isChecking
                  ? "Saving…"
                  : "Save label"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setFork(null);
                  setKind(null);
                }}
              >
                Cancel
              </Button>
            </div>
          ) : null}
          <InlineError message={apply.error} />
          {impact.dialog}
        </div>
      ) : null}
    </div>
  );
}

/** Selectable word indices whose spans overlap `[start, end)`. */
export function wordIndicesOverlappingSpan(
  words: readonly AnnotatorWord[],
  span: { start: number; end: number }
): Set<number> {
  const next = new Set<number>();
  for (const word of words) {
    if (!word.selectable) continue;
    if (word.end <= span.start || word.start >= span.end) continue;
    next.add(word.index);
  }
  return next;
}

export function selectedPhrase(
  words: readonly AnnotatorWord[],
  selected: ReadonlySet<number>
): { text: string; start: number; end: number } | null {
  const ordered = words.filter(
    (word) => selected.has(word.index) && word.selectable
  );
  if (ordered.length === 0) return null;
  const first = ordered[0]!;
  const last = ordered[ordered.length - 1]!;
  const text = words
    .filter((word) => word.index >= first.index && word.index <= last.index)
    .map((word) => word.text)
    .join("");
  return { text: text.trim(), start: first.start, end: last.end };
}

export function toggleContiguous(
  words: readonly AnnotatorWord[],
  selected: ReadonlySet<number>,
  wordIndex: number
): Set<number> {
  const word = words[wordIndex];
  if (!word?.selectable) return new Set(selected);

  if (selected.size === 0) return new Set([wordIndex]);
  if (selected.has(wordIndex)) {
    const indices = [...selected].sort((a, b) => a - b);
    const first = indices[0]!;
    const last = indices[indices.length - 1]!;
    if (wordIndex === first || wordIndex === last) {
      const next = new Set(selected);
      next.delete(wordIndex);
      return next;
    }
    return new Set([wordIndex]);
  }

  const indices = [...selected].sort((a, b) => a - b);
  const first = indices[0]!;
  const last = indices[indices.length - 1]!;
  const next = new Set<number>();
  for (
    let i = Math.min(first, wordIndex);
    i <= Math.max(last, wordIndex);
    i += 1
  ) {
    if (words[i]?.selectable) next.add(i);
  }
  return next;
}

export function toValueKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function initialSelection(
  words: readonly AnnotatorWord[],
  initialSelectedText?: string
): Set<number> {
  const needle = initialSelectedText?.trim().toLowerCase();
  if (!needle) return new Set();
  // Prefer matching contiguous selectable words whose joined text equals the needle
  for (let start = 0; start < words.length; start += 1) {
    if (!words[start]?.selectable) continue;
    let text = "";
    const indices: number[] = [];
    for (let end = start; end < words.length; end += 1) {
      const word = words[end]!;
      text += word.text;
      if (word.selectable) indices.push(word.index);
      if (text.trim().toLowerCase() === needle) return new Set(indices);
      if (text.trim().length > needle.length) break;
    }
  }
  return new Set();
}

function canSave(input: {
  kind: LexiconKind;
  concept: ConceptRef | null;
  createNew: boolean;
  canonicalName: string;
  relationshipType: RelationshipType | "";
  relatedConcept: ConceptRef | null;
  relatedCreateName: string;
  attributeValueId: string;
  definitionId: string;
  createNewDefinition: boolean;
  newDefinitionKey: string;
  newDefinitionName: string;
  newKey: string;
  newLabel: string;
  preparationId: string;
  valueKey: string;
}): boolean {
  if (input.kind === "COMMENT") return true;
  if (input.kind === "FOOD") {
    // After Create new auto-creates, concept is set and Save label maps the phrase.
    if (input.concept) return true;
    if (input.createNew) {
      if (!input.canonicalName.trim()) return false;
      if (input.relationshipType) {
        const relatedName = input.relatedCreateName.trim();
        if (!input.relatedConcept && !relatedName) return false;
        if (
          relatedName &&
          relatedName.toLowerCase() === input.canonicalName.trim().toLowerCase()
        )
          return false;
      }
      return true;
    }
    return false;
  }
  if (input.kind === "ATTRIBUTE") {
    if (input.createNew) {
      const hasDimension = input.createNewDefinition
        ? Boolean(
            input.newDefinitionKey.trim() && input.newDefinitionName.trim()
          )
        : Boolean(input.definitionId);
      return Boolean(
        hasDimension && input.newKey.trim() && input.newLabel.trim()
      );
    }
    return Boolean(input.attributeValueId);
  }
  if (input.kind === "PREPARATION") {
    if (input.createNew)
      return Boolean(input.newKey.trim() && input.newLabel.trim());
    return Boolean(input.preparationId);
  }
  return Boolean(input.valueKey.trim());
}

function buildPayload(input: {
  kind: LexiconKind;
  phrase: string;
  mentionId: string;
  concept: ConceptRef | null;
  createNew: boolean;
  canonicalName: string;
  relationshipType: RelationshipType | "";
  relatedConcept: ConceptRef | null;
  relatedCreateName: string;
  attributeValueId: string;
  definitionId: string;
  createNewDefinition: boolean;
  newDefinitionKey: string;
  newDefinitionName: string;
  newKey: string;
  newLabel: string;
  preparationId: string;
  valueKey: string;
  flagForGrammarReview: boolean;
}): DecisionPayload | null {
  if (input.kind === "COMMENT")
    return {
      type: "IGNORE_TOKEN",
      token: input.phrase,
      ...(input.flagForGrammarReview ? { flagForGrammarReview: true } : {}),
    };
  if (input.kind === "FOOD") {
    // Prefer mapping onto a catalog ingredient (Existing, or Create then edit on the card).
    if (input.concept) {
      return {
        type: "CORRECT_MENTION",
        mentionId: input.mentionId,
        conceptId: input.concept.id,
        attributeValueIds: [],
        teachPhrase: input.phrase,
      };
    }
    if (input.createNew) {
      const relatedName = input.relatedCreateName.trim().toLowerCase();
      const relationships =
        input.relationshipType && input.relatedConcept
          ? [
              {
                targetConceptId: input.relatedConcept.id,
                relationshipType: input.relationshipType,
              },
            ]
          : input.relationshipType && relatedName
            ? [
                {
                  relationshipType: input.relationshipType,
                  createTarget: { canonicalName: relatedName },
                },
              ]
            : [];
      return {
        type: "CREATE_CONCEPT",
        canonicalName: input.canonicalName.trim().toLowerCase(),
        phrase: input.phrase,
        relationships,
        mentionId: input.mentionId,
      };
    }
    return null;
  }
  if (input.kind === "ATTRIBUTE") {
    if (input.createNew) {
      if (!input.newKey || !input.newLabel) return null;
      if (input.createNewDefinition) {
        if (!input.newDefinitionKey || !input.newDefinitionName) return null;
        return {
          type: "CLASSIFY_MODIFIER",
          token: input.phrase,
          role: "ATTRIBUTE",
          newAttribute: {
            newDefinition: {
              key: input.newDefinitionKey,
              name: input.newDefinitionName,
            },
            key: input.newKey,
            label: input.newLabel,
          },
        };
      }
      if (!input.definitionId) return null;
      return {
        type: "CLASSIFY_MODIFIER",
        token: input.phrase,
        role: "ATTRIBUTE",
        newAttribute: {
          definitionId: input.definitionId,
          key: input.newKey,
          label: input.newLabel,
        },
      };
    }
    if (!input.attributeValueId) return null;
    return {
      type: "CLASSIFY_MODIFIER",
      token: input.phrase,
      role: "ATTRIBUTE",
      attributeValueId: input.attributeValueId,
    };
  }
  if (input.kind === "PREPARATION") {
    if (input.createNew) {
      if (!input.newKey || !input.newLabel) return null;
      return {
        type: "CLASSIFY_MODIFIER",
        token: input.phrase,
        role: "PREPARATION",
        newPreparation: {
          key: input.newKey,
          label: input.newLabel,
        },
      };
    }
    if (!input.preparationId) return null;
    return {
      type: "CLASSIFY_MODIFIER",
      token: input.phrase,
      role: "PREPARATION",
      preparationId: input.preparationId,
    };
  }
  if (!input.valueKey) return null;
  return {
    type: "CLASSIFY_MODIFIER",
    token: input.phrase,
    role: input.kind,
    valueKey: input.valueKey,
  };
}

function ExistingOrCreate({
  createNew,
  onCreateNewChange,
  existingLabel,
  createLabel = "Create new",
}: {
  createNew: boolean;
  onCreateNewChange: (value: boolean) => void;
  existingLabel: string;
  createLabel?: string;
}): ReactNode {
  return (
    <div className="flex gap-2">
      <button
        type="button"
        className={cn(
          "rounded-md px-2 py-1 text-xs font-medium",
          !createNew
            ? "bg-greyscale-900 text-white"
            : "bg-white ring-1 ring-greyscale-200"
        )}
        onClick={() => onCreateNewChange(false)}
      >
        {existingLabel}
      </button>
      <button
        type="button"
        className={cn(
          "rounded-md px-2 py-1 text-xs font-medium",
          createNew
            ? "bg-greyscale-900 text-white"
            : "bg-white ring-1 ring-greyscale-200"
        )}
        onClick={() => onCreateNewChange(true)}
      >
        {createLabel}
      </button>
    </div>
  );
}

function tokenCovering(
  word: AnnotatorWord,
  tokens: readonly SyntaxToken[]
): SyntaxToken | undefined {
  return tokens.find(
    (token) =>
      token.kind !== "PUNCT" &&
      token.span.start <= word.start &&
      token.span.end >= word.end
  );
}

const REMOVABLE_ROLES = new Set([
  "COMMENT",
  "ATTRIBUTE",
  "PREPARATION",
  "DEGREE",
  "MEASUREMENT_MODIFIER",
  "INSTRUCTION",
]);

/** Active lexicon entries that cover the selected span and can be retired from the annotator. */
function lexiconEntriesCovering(
  phrase: { start: number; end: number; text: string },
  tokens: readonly SyntaxToken[]
): { entryId: string; role: string; text: string }[] {
  const found = new Map<string, { entryId: string; role: string; text: string }>();
  for (const token of tokens) {
    if (token.kind !== "LEXEME") continue;
    if (token.span.end <= phrase.start || token.span.start >= phrase.end)
      continue;
    const role = token.roles.find((candidate) => REMOVABLE_ROLES.has(candidate));
    if (!role) continue;
    for (const entryId of token.entryIds ?? []) {
      if (found.has(entryId)) continue;
      found.set(entryId, {
        entryId,
        role,
        text: token.span.text || phrase.text,
      });
    }
  }
  return [...found.values()];
}

function FoodFields({
  phrase,
  concept,
  onConceptChange,
  onSearch,
  ingredientCuration,
  createNew,
  onCreateNewChange,
  canonicalName,
}: {
  phrase: string;
  concept: ConceptRef | null;
  onConceptChange: (value: ConceptRef | null) => void;
  onSearch: SearchConcepts;
  ingredientCuration?: IngredientCurationActions;
  createNew: boolean;
  onCreateNewChange: (value: boolean) => void;
  canonicalName: string;
  onCanonicalNameChange: (value: string) => void;
  relationshipType: RelationshipType | "";
  onRelationshipTypeChange: (value: RelationshipType | "") => void;
  relatedConcept: ConceptRef | null;
  onRelatedConceptChange: (value: ConceptRef | null) => void;
  relatedCreateName: string;
  onRelatedCreateNameChange: (value: string) => void;
  relatedDraft: string;
  onRelatedDraftChange: (value: string) => void;
}): ReactNode {
  const [card, setCard] = useState<IngredientDetail | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [isLoadingCard, setIsLoadingCard] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const pendingCreateRef = useRef<{
    name: string;
    promise: Promise<IngredientDetail | null>;
  } | null>(null);

  const {
    onLoadIngredient,
    onSaveIngredient,
    onDeleteIngredient,
    onCreateIngredient,
    onSearchIngredients,
    onCheckName,
    categoryOptions = [],
  } = ingredientCuration ?? {};

  const canEditCard = Boolean(onSaveIngredient && onSearchIngredients);
  const createName = (canonicalName.trim() || phrase.trim()).toLowerCase();

  useEffect(() => {
    if (!concept || !onLoadIngredient) {
      if (!concept) setCard(null);
      return;
    }
    let cancelled = false;
    setIsLoadingCard(true);
    setCardError(null);
    void onLoadIngredient(concept.id)
      .then((detail) => {
        if (cancelled) return;
        setCard(detail);
        setCardError(detail ? null : "Ingredient not found");
      })
      .catch(() => {
        if (cancelled) return;
        setCard(null);
        setCardError("Could not load ingredient");
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCard(false);
      });
    return () => {
      cancelled = true;
    };
  }, [concept, onLoadIngredient]);

  // Prefer an exact catalog match for the selected phrase so the card appears immediately.
  useEffect(() => {
    if (createNew || concept || !phrase.trim()) return;
    let cancelled = false;
    void onSearch(phrase.trim()).then((options) => {
      if (cancelled) return;
      const exact = options.find(
        (option) =>
          option.canonicalName.toLowerCase() === phrase.trim().toLowerCase()
      );
      if (exact) onConceptChange(exact);
    });
    return () => {
      cancelled = true;
    };
  }, [createNew, concept, phrase, onSearch, onConceptChange]);

  // Create new → create immediately and open the full card (one step).
  useEffect(() => {
    if (!createNew || concept || !onCreateIngredient || !createName) return;
    let cancelled = false;
    setIsCreating(true);
    setCardError(null);

    const pending = pendingCreateRef.current;
    const createPromise =
      pending?.name === createName
        ? pending.promise
        : (() => {
            const promise = onCreateIngredient({
              name: createName,
              plural: null,
            });
            pendingCreateRef.current = { name: createName, promise };
            return promise;
          })();

    void createPromise
      .then(async (detail) => {
        if (cancelled) return;
        if (detail) {
          setCard(detail);
          onConceptChange({
            id: detail.id,
            canonicalName: detail.name,
            status: detail.isReviewed ? "VERIFIED" : "PROPOSED",
          });
          return;
        }
        // Name may already exist — fall back to Existing with that match.
        const options = await onSearch(createName);
        if (cancelled) return;
        const exact = options.find(
          (option) =>
            option.canonicalName.toLowerCase() === createName.toLowerCase()
        );
        if (exact) {
          onCreateNewChange(false);
          onConceptChange(exact);
          return;
        }
        setCardError("Could not create ingredient");
      })
      .catch(async () => {
        if (cancelled) return;
        try {
          const options = await onSearch(createName);
          if (cancelled) return;
          const exact = options.find(
            (option) =>
              option.canonicalName.toLowerCase() === createName.toLowerCase()
          );
          if (exact) {
            onCreateNewChange(false);
            onConceptChange(exact);
            return;
          }
        } catch {
          /* ignore search fallback errors */
        }
        setCardError("Could not create ingredient");
      })
      .finally(() => {
        if (pendingCreateRef.current?.name === createName) {
          pendingCreateRef.current = null;
        }
        if (!cancelled) setIsCreating(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    createNew,
    concept,
    createName,
    onCreateIngredient,
    onConceptChange,
    onCreateNewChange,
    onSearch,
  ]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <button
          type="button"
          aria-pressed={!createNew}
          className={cn(
            "rounded-md px-2 py-1 text-xs font-medium",
            !createNew
              ? "bg-greyscale-900 text-white"
              : "bg-white ring-1 ring-greyscale-200"
          )}
          onClick={() => onCreateNewChange(false)}
        >
          Existing ingredient
        </button>
        <button
          type="button"
          aria-pressed={createNew}
          className={cn(
            "rounded-md px-2 py-1 text-xs font-medium",
            createNew
              ? "bg-greyscale-900 text-white"
              : "bg-white ring-1 ring-greyscale-200"
          )}
          onClick={() => {
            pendingCreateRef.current = null;
            onCreateNewChange(true);
            onConceptChange(null);
            setCard(null);
          }}
        >
          Create new
        </button>
      </div>

      {!createNew ? (
        <ConceptPicker
          key={`ingredient-${phrase}`}
          label="Ingredient"
          value={concept}
          onChange={onConceptChange}
          onSearch={onSearch}
          initialQuery={phrase}
          placeholder={phrase || "Search ingredients"}
        />
      ) : null}

      {isCreating || isLoadingCard ? (
        <p className="text-xs text-greyscale-600" role="status">
          {isCreating ? "Creating ingredient…" : "Loading ingredient…"}
        </p>
      ) : null}
      {cardError ? (
        <p className="text-xs text-error-800" role="status">
          {cardError}
        </p>
      ) : null}

      {createNew && !concept && !onCreateIngredient && createName ? (
        <p className="text-xs text-greyscale-600">
          Save label will create “{createName}” as a new ingredient.
        </p>
      ) : null}

      {card && canEditCard ? (
        <div className="max-h-[36rem] overflow-y-auto rounded-md bg-white ring-1 ring-greyscale-200">
          <IngredientCard
            key={card.id}
            ingredient={card}
            categoryOptions={categoryOptions}
            isReviewQueue
            showSaveAndNext={false}
            onSave={onSaveIngredient!}
            onSearch={onSearchIngredients!}
            onCheckName={onCheckName}
            onDelete={onDeleteIngredient}
            onCreateOption={
              onCreateIngredient
                ? async (name) => {
                    const detail = await onCreateIngredient({
                      name,
                      plural: null,
                    });
                    if (!detail)
                      throw new Error("Could not add that ingredient");
                    return { id: detail.id, name: detail.name };
                  }
                : undefined
            }
            onSaved={() => {
              setCard((current) =>
                current ? { ...current, isReviewed: true } : current
              );
              if (!onLoadIngredient) return;
              void onLoadIngredient(card.id).then((detail) => {
                if (detail) setCard(detail);
              });
            }}
            onDeleted={() => {
              setCard(null);
              onConceptChange(null);
            }}
          />
          <p className="border-t border-greyscale-200 px-3 py-2 text-xs text-greyscale-600">
            Edit names, properties, and base ingredients here. Save label
            teaches “{phrase}” for this line.
          </p>
        </div>
      ) : null}

      {!createNew && !concept ? (
        <p className="text-xs text-greyscale-600">
          Search and pick an ingredient to open its card. Use Create new if it
          is not in the catalog yet.
        </p>
      ) : null}

      {card && !canEditCard ? (
        <p className="text-xs text-greyscale-600">
          Ingredient selected. Catalog editing is unavailable in this view.
        </p>
      ) : null}
    </div>
  );
}

function AttributeFields({
  vocabulary,
  createNew,
  onCreateNewChange,
  attributeValueId,
  onAttributeValueIdChange,
  definitionId,
  onDefinitionIdChange,
  createNewDefinition,
  onCreateNewDefinitionChange,
  newDefinitionKey,
  onNewDefinitionKeyChange,
  newDefinitionName,
  onNewDefinitionNameChange,
  newKey,
  onNewKeyChange,
  newLabel,
  onNewLabelChange,
}: {
  vocabulary: TeachVocabulary | null;
  createNew: boolean;
  onCreateNewChange: (value: boolean) => void;
  attributeValueId: string;
  onAttributeValueIdChange: (value: string) => void;
  definitionId: string;
  onDefinitionIdChange: (value: string) => void;
  createNewDefinition: boolean;
  onCreateNewDefinitionChange: (value: boolean) => void;
  newDefinitionKey: string;
  onNewDefinitionKeyChange: (value: string) => void;
  newDefinitionName: string;
  onNewDefinitionNameChange: (value: string) => void;
  newKey: string;
  onNewKeyChange: (value: string) => void;
  newLabel: string;
  onNewLabelChange: (value: string) => void;
}): ReactNode {
  const valueId = useId();
  const definitionFieldId = useId();
  const definitionNameId = useId();
  const definitionKeyId = useId();
  const keyId = useId();
  const labelId = useId();
  if (!vocabulary) {
    return <p className="text-sm text-greyscale-600">Loading vocabulary…</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <ExistingOrCreate
        createNew={createNew}
        onCreateNewChange={onCreateNewChange}
        existingLabel="Existing attribute"
      />
      {createNew ? (
        <>
          <ExistingOrCreate
            createNew={createNewDefinition}
            onCreateNewChange={onCreateNewDefinitionChange}
            existingLabel="Existing dimension"
            createLabel="New dimension"
          />
          {createNewDefinition ? (
            <>
              <div className="flex flex-col gap-1">
                <Label htmlFor={definitionNameId}>Dimension name</Label>
                <Input
                  id={definitionNameId}
                  value={newDefinitionName}
                  onChange={(event) => {
                    const name = event.target.value;
                    onNewDefinitionNameChange(name);
                    if (
                      !newDefinitionKey ||
                      newDefinitionKey === toValueKey(newDefinitionName)
                    )
                      onNewDefinitionKeyChange(toValueKey(name));
                  }}
                  placeholder="e.g. Packaging"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={definitionKeyId}>Dimension key</Label>
                <Input
                  id={definitionKeyId}
                  value={newDefinitionKey}
                  onChange={(event) =>
                    onNewDefinitionKeyChange(
                      toValueKey(event.target.value) || event.target.value
                    )
                  }
                  placeholder="packaging"
                />
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-1">
              <Label htmlFor={definitionFieldId}>Dimension</Label>
              <select
                id={definitionFieldId}
                className="h-9 rounded-md border border-greyscale-300 bg-white px-2 text-sm"
                value={definitionId}
                onChange={(event) => onDefinitionIdChange(event.target.value)}
              >
                <option value="">Choose…</option>
                {vocabulary.definitions.map((definition) => (
                  <option key={definition.id} value={definition.id}>
                    {definition.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex flex-col gap-1">
            <Label htmlFor={labelId}>Value label</Label>
            <Input
              id={labelId}
              value={newLabel}
              onChange={(event) => onNewLabelChange(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={keyId}>Value key</Label>
            <Input
              id={keyId}
              value={newKey}
              onChange={(event) =>
                onNewKeyChange(toValueKey(event.target.value) || event.target.value)
              }
            />
            <p className="text-xs text-greyscale-600">
              Lowercase snake_case ids stored in the lexicon.
            </p>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-1">
          <Label htmlFor={valueId}>Attribute value</Label>
          <select
            id={valueId}
            className="h-9 rounded-md border border-greyscale-300 bg-white px-2 text-sm"
            value={attributeValueId}
            onChange={(event) => onAttributeValueIdChange(event.target.value)}
          >
            <option value="">Choose…</option>
            {vocabulary.attributeValues.map((value) => (
              <option key={value.id} value={value.id}>
                {value.definitionName}: {value.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

function PreparationFields({
  vocabulary,
  createNew,
  onCreateNewChange,
  preparationId,
  onPreparationIdChange,
  newKey,
  onNewKeyChange,
  newLabel,
  onNewLabelChange,
}: {
  vocabulary: TeachVocabulary | null;
  createNew: boolean;
  onCreateNewChange: (value: boolean) => void;
  preparationId: string;
  onPreparationIdChange: (value: string) => void;
  newKey: string;
  onNewKeyChange: (value: string) => void;
  newLabel: string;
  onNewLabelChange: (value: string) => void;
}): ReactNode {
  const prepId = useId();
  const keyId = useId();
  const labelId = useId();
  if (!vocabulary) {
    return <p className="text-sm text-greyscale-600">Loading vocabulary…</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <ExistingOrCreate
        createNew={createNew}
        onCreateNewChange={onCreateNewChange}
        existingLabel="Existing preparation"
      />
      {createNew ? (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor={labelId}>Label</Label>
            <Input
              id={labelId}
              value={newLabel}
              onChange={(event) => onNewLabelChange(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={keyId}>Key</Label>
            <Input
              id={keyId}
              value={newKey}
              onChange={(event) =>
                onNewKeyChange(toValueKey(event.target.value) || event.target.value)
              }
            />
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-1">
          <Label htmlFor={prepId}>Preparation</Label>
          <select
            id={prepId}
            className="h-9 rounded-md border border-greyscale-300 bg-white px-2 text-sm"
            value={preparationId}
            onChange={(event) => onPreparationIdChange(event.target.value)}
          >
            <option value="">Choose…</option>
            {vocabulary.preparations.map((value) => (
              <option key={value.id} value={value.id}>
                {value.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

function ValueKeyFields({
  kind,
  vocabulary,
  createNew,
  onCreateNewChange,
  valueKey,
  onChange,
}: {
  kind: "DEGREE" | "MEASUREMENT_MODIFIER" | "INSTRUCTION";
  vocabulary: TeachVocabulary | null;
  createNew: boolean;
  onCreateNewChange: (value: boolean) => void;
  valueKey: string;
  onChange: (value: string) => void;
}): ReactNode {
  const id = useId();
  const suggestions =
    kind === "DEGREE"
      ? (vocabulary?.degreeKeys ?? [])
      : kind === "MEASUREMENT_MODIFIER"
        ? (vocabulary?.measurementModifierKeys ?? [])
        : (vocabulary?.instructionKeys ?? []);
  return (
    <div className="flex flex-col gap-2">
      <ExistingOrCreate
        createNew={createNew}
        onCreateNewChange={onCreateNewChange}
        existingLabel="Existing value"
      />
      <div className="flex flex-col gap-1">
        <Label htmlFor={id}>{createNew ? "New value key" : "Value key"}</Label>
        <Input
          id={id}
          value={valueKey}
          list={createNew ? undefined : `${id}-list`}
          onChange={(event) =>
            onChange(
              createNew
                ? toValueKey(event.target.value) || event.target.value
                : event.target.value
            )
          }
        />
        {!createNew ? (
          <datalist id={`${id}-list`}>
            {suggestions.map((suggestion) => (
              <option key={suggestion} value={suggestion} />
            ))}
          </datalist>
        ) : (
          <p className="text-xs text-greyscale-600">
            Saves a new {kind.toLowerCase().replace(/_/g, " ")} lexicon entry for
            this phrase.
          </p>
        )}
      </div>
    </div>
  );
}


import { ConceptPicker } from "./concept-picker";
import { useImpactConfirmation } from "./impact-confirmation";
import {
  type IngredientCurationActions,
  selectedPhrase,
  toValueKey,
  tokenizeLine,
  toggleContiguous,
  wordIndicesOverlappingSpan,
} from "./mention-annotator";
import type {
  ApplyDecisionResult,
  ConceptRef,
  DecisionPayload,
  PreviewDecision,
  SearchConcepts,
  TeachVocabulary,
  TextSpan,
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

import { IngredientCard } from "../ingredients/components/ingredient-card";
import type { IngredientDetail } from "../ingredients/types";
import { splitIngredientNames } from "../notes/components/remaining-unknown-ingredients";
import { InlineError, type MutationAction, useMutation } from "../shared";

type LexiconKind =
  | "FOOD"
  | "FOOD_PART"
  | "ATTRIBUTE"
  | "PREPARATION"
  | "DEGREE"
  | "MEASUREMENT_MODIFIER"
  | "INSTRUCTION"
  | "COMMENT";

type RelationshipType = "IS_A" | "PART_OF" | "DERIVED_FROM" | "PROCESSED_FROM";

type FoodMode = "existing" | "quick" | "full";

/** Survives Teach page remounts when create/save refetches the discovery query. */
interface TeachFoodSession {
  foodMode: FoodMode;
  fork: "FOOD" | "FOOD_PART" | "MODIFIER" | "COMMENT" | null;
  kind: LexiconKind | null;
  concept: ConceptRef | null;
  canonicalName: string;
  selected: number[];
}

function foodSessionKey(discoveryId: string): string {
  return `peas:teach-food:${discoveryId}`;
}

function readFoodSession(discoveryId: string): TeachFoodSession | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(foodSessionKey(discoveryId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TeachFoodSession;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeFoodSession(
  discoveryId: string,
  session: TeachFoodSession
): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(foodSessionKey(discoveryId), JSON.stringify(session));
  } catch {
    /* ignore quota */
  }
}

function clearFoodSession(discoveryId: string): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(foodSessionKey(discoveryId));
  } catch {
    /* ignore */
  }
}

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

const PRIMARY_ACTIONS: {
  kind: "FOOD" | "FOOD_PART" | "MODIFIER" | "COMMENT";
  label: string;
  hint: string;
}[] = [
  {
    kind: "FOOD",
    label: "Ingredient",
    hint: "Names the ingredient or a part of it",
  },
  {
    kind: "FOOD_PART",
    label: "Part / product word",
    hint: "Composes with a source (zest, juice, thigh, …)",
  },
  {
    kind: "MODIFIER",
    label: "Modifies ingredient",
    hint: "Attribute, preparation, degree, …",
  },
  {
    kind: "COMMENT",
    label: "Comment",
    hint: "Aside / parenthetical; leave out of the reading",
  },
];

const MODIFIER_ACTIONS: {
  kind: Exclude<LexiconKind, "FOOD" | "FOOD_PART" | "COMMENT">;
  label: string;
  hint: string;
}[] = [
  { kind: "ATTRIBUTE", label: "Attribute", hint: "dry, boneless, fresh, …" },
  { kind: "PREPARATION", label: "Preparation", hint: "chopped, diced, …" },
  { kind: "DEGREE", label: "Degree", hint: "finely, lightly, …" },
  {
    kind: "MEASUREMENT_MODIFIER",
    label: "Measure mod",
    hint: "heaping, packed, …",
  },
  { kind: "INSTRUCTION", label: "Instruction", hint: "divided, optional, …" },
];

export interface DiscoveryFoodAnnotatorProps {
  discoveryId: string;
  lineText: string;
  /** Span of the unknown food phrase in `lineText`. */
  span: TextSpan;
  vocabulary: TeachVocabulary;
  onApplyDecision: MutationAction<
    [payload: DecisionPayload, discoveryId: string | null],
    ApplyDecisionResult
  >;
  onSearchConcepts: SearchConcepts;
  onPreviewDecision: PreviewDecision;
  ingredientCuration?: IngredientCurationActions;
  /** Called when the discovery is resolved (last unknown taught). */
  onComplete: (summary: string) => void;
  /** Live impact preview for the in-progress draft. */
  onPayloadChange?: (payload: DecisionPayload | null) => void;
  deferButton?: ReactNode;
}

/**
 * Token teach session for UNKNOWN_FOOD_PHRASE and UNKNOWN_MODIFIER: selectable tokens on an example line, classify each selection (ingredient / modifier / comment), require every unknown span word before Done closes the discovery. Expanding the selection (e.g. sea → sea salt) lets curators create a multi-word ingredient.
 */
export function DiscoveryFoodAnnotator({
  discoveryId,
  lineText,
  span,
  vocabulary,
  onApplyDecision,
  onSearchConcepts,
  onPreviewDecision,
  ingredientCuration,
  onComplete,
  onPayloadChange,
  deferButton,
}: DiscoveryFoodAnnotatorProps): ReactNode {
  const words = useMemo(() => tokenizeLine(lineText), [lineText]);
  const unknownIndices = useMemo(
    () => wordIndicesOverlappingSpan(words, span),
    [words, span]
  );
  const [taughtUnknown, setTaughtUnknown] = useState<Set<number>>(
    () => new Set()
  );
  const remainingUnknown = useMemo(() => {
    const next = new Set<number>();
    for (const index of unknownIndices)
      if (!taughtUnknown.has(index)) next.add(index);
    return next;
  }, [unknownIndices, taughtUnknown]);

  const restoredSession = useMemo(
    () => readFoodSession(discoveryId),
    [discoveryId]
  );
  const [selected, setSelected] = useState<Set<number>>(
    () =>
      new Set(
        restoredSession?.selected?.length
          ? restoredSession.selected
          : unknownIndices
      )
  );
  const [fork, setFork] = useState<
    "FOOD" | "FOOD_PART" | "MODIFIER" | "COMMENT" | null
  >(() => restoredSession?.fork ?? null);
  const [kind, setKind] = useState<LexiconKind | null>(
    () => restoredSession?.kind ?? null
  );
  const [foodMode, setFoodMode] = useState<FoodMode>(
    () => restoredSession?.foodMode ?? "existing"
  );
  const [flagForGrammarReview, setFlagForGrammarReview] = useState(false);
  const [concept, setConcept] = useState<ConceptRef | null>(
    () => restoredSession?.concept ?? null
  );
  const [canonicalName, setCanonicalName] = useState(
    () => restoredSession?.canonicalName ?? ""
  );
  /** Set only when the selected phrase already looks plural (singular goes in canonicalName). */
  const [pluralName, setPluralName] = useState<string | null>(null);
  const [relationshipType, setRelationshipType] = useState<
    RelationshipType | ""
  >("");
  const [relatedConcept, setRelatedConcept] = useState<ConceptRef | null>(
    null
  );
  const [relatedCreateName, setRelatedCreateName] = useState("");
  const [relatedDraft, setRelatedDraft] = useState("");
  const [attributeValueId, setAttributeValueId] = useState("");
  const [definitionId, setDefinitionId] = useState("");
  const [createNewDefinition, setCreateNewDefinition] = useState(false);
  const [newDefinitionKey, setNewDefinitionKey] = useState("");
  const [newDefinitionName, setNewDefinitionName] = useState("");
  const [createNewModifier, setCreateNewModifier] = useState(false);
  const [preparationId, setPreparationId] = useState("");
  const [valueKey, setValueKey] = useState("");
  const [newKey, setNewKey] = useState("");
  const [newLabel, setNewLabel] = useState("");
  /** When teaching FOOD_PART, optionally create "{source} {part}" in the same Done. */
  const [composeAlso, setComposeAlso] = useState(false);
  const [composeName, setComposeName] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const apply = useMutation(onApplyDecision);
  const impact = useImpactConfirmation(onPreviewDecision);
  const phrase = useMemo(
    () => selectedPhrase(words, selected),
    [words, selected]
  );
  const phraseText = phrase?.text ?? "";

  function applyPhraseNames(text: string) {
    const { name, plural } = splitIngredientNames(text);
    setCanonicalName(name);
    setPluralName(plural);
  }

  const resetForm = useCallback(() => {
    setFork(null);
    setKind(null);
    setFoodMode("existing");
    setFlagForGrammarReview(false);
    setConcept(null);
    setCanonicalName("");
    setPluralName(null);
    setRelationshipType("");
    setRelatedConcept(null);
    setRelatedCreateName("");
    setRelatedDraft("");
    setAttributeValueId("");
    setDefinitionId("");
    setCreateNewDefinition(false);
    setNewDefinitionKey("");
    setNewDefinitionName("");
    setCreateNewModifier(false);
    setPreparationId("");
    setValueKey("");
    setNewKey("");
    setNewLabel("");
    setComposeAlso(false);
    setComposeName("");
    clearFoodSession(discoveryId);
  }, [discoveryId]);

  useEffect(() => {
    const hasSession =
      foodMode !== "existing" || concept !== null || fork !== null;
    if (!hasSession) return;
    writeFoodSession(discoveryId, {
      foodMode,
      fork,
      kind,
      concept,
      canonicalName,
      selected: [...selected].sort((a, b) => a - b),
    });
  }, [discoveryId, foodMode, fork, kind, concept, canonicalName, selected]);

  const selectRemaining = useCallback(
    (remaining: Set<number>) => {
      setSelected(new Set(remaining));
      resetForm();
    },
    [resetForm]
  );

  useEffect(() => {
    if (kind === "FOOD" && foodMode !== "existing" && phraseText)
      applyPhraseNames(phraseText);
  }, [kind, foodMode, phraseText]);

  function pickFork(next: "FOOD" | "FOOD_PART" | "MODIFIER" | "COMMENT") {
    setFork(next);
    setKind(
      next === "FOOD"
        ? "FOOD"
        : next === "FOOD_PART"
          ? "FOOD_PART"
          : next === "COMMENT"
            ? "COMMENT"
            : null
    );
    setFlagForGrammarReview(false);
    setFoodMode("existing");
    setConcept(null);
    applyPhraseNames(phraseText);
    setValueKey(toValueKey(phraseText));
    setNewKey(toValueKey(phraseText));
    setNewLabel(phraseText);
    setComposeAlso(false);
    setComposeName("");
    setRelationshipType("");
    setRelatedConcept(null);
    setRelatedCreateName("");
    setRelatedDraft("");
    if (next === "FOOD_PART") {
      const source = inferYieldSource(lineText);
      const part = phraseText.trim().toLowerCase();
      setComposeName(source && part ? `${source} ${part}` : "");
      setRelationshipType(defaultPartRelationship(part));
      if (source) setRelatedDraft(source);
    }
  }

  function pickKind(next: LexiconKind) {
    setKind(next);
    const key = toValueKey(phraseText);
    setValueKey(key);
    setNewKey(key);
    setNewLabel(phraseText);
    if (next === "ATTRIBUTE") {
      const match = vocabulary.attributeValues.find(
        (value) =>
          value.label.toLowerCase() === phraseText.toLowerCase() ||
          value.key === key
      );
      setAttributeValueId(match?.id ?? "");
      setDefinitionId(
        match?.definitionId ?? vocabulary.definitions[0]?.id ?? ""
      );
      setCreateNewDefinition(vocabulary.definitions.length === 0);
      setCreateNewModifier(!match);
    } else if (next === "PREPARATION") {
      const match = vocabulary.preparations.find(
        (value) =>
          value.label.toLowerCase() === phraseText.toLowerCase() ||
          phraseText.toLowerCase().startsWith(value.key)
      );
      setPreparationId(match?.id ?? "");
      setCreateNewModifier(!match);
    } else if (next !== "FOOD" && next !== "COMMENT") {
      const known =
        next === "DEGREE"
          ? vocabulary.degreeKeys
          : next === "MEASUREMENT_MODIFIER"
            ? vocabulary.measurementModifierKeys
            : vocabulary.instructionKeys;
      setCreateNewModifier(!known.includes(key));
    }
  }

  const draftPayload = useMemo(() => {
    if (!phrase || !kind) return null;
    const fallbackNames = splitIngredientNames(phrase.text);
    return buildDiscoveryPayload({
      kind,
      phrase: phrase.text,
      foodMode,
      concept,
      canonicalName: (
        canonicalName.trim() ||
        fallbackNames.name ||
        phrase.text
      ).toLowerCase(),
      plural: pluralName,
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
      createNewModifier,
      newKey: newKey.trim() || toValueKey(phrase.text),
      newLabel: newLabel.trim() || phrase.text,
      preparationId,
      valueKey: valueKey.trim() || toValueKey(phrase.text),
      flagForGrammarReview,
    });
  }, [
    phrase,
    kind,
    foodMode,
    concept,
    canonicalName,
    pluralName,
    relationshipType,
    relatedConcept,
    relatedCreateName,
    relatedDraft,
    attributeValueId,
    definitionId,
    createNewDefinition,
    newDefinitionKey,
    newDefinitionName,
    createNewModifier,
    newKey,
    newLabel,
    preparationId,
    valueKey,
    flagForGrammarReview,
  ]);

  const composePayload = useMemo((): DecisionPayload | null => {
    if (kind !== "FOOD_PART" || !composeAlso) return null;
    const name = composeName.trim().toLowerCase();
    if (!name) return null;
    const relatedName = (
      relatedCreateName.trim() || relatedDraft.trim()
    ).toLowerCase();
    if (!relationshipType) return null;
    if (!relatedConcept && !relatedName) return null;
    if (relatedName && relatedName === name) return null;
    const relationships =
      relatedConcept
        ? [
            {
              targetConceptId: relatedConcept.id,
              relationshipType,
            },
          ]
        : [
            {
              relationshipType,
              createTarget: { canonicalName: relatedName },
            },
          ];
    // phrase === canonicalName so bare "zest" is not aliased onto the composed food.
    return {
      type: "CREATE_CONCEPT",
      canonicalName: name,
      phrase: name,
      relationships,
    };
  }, [
    kind,
    composeAlso,
    composeName,
    relationshipType,
    relatedConcept,
    relatedCreateName,
    relatedDraft,
  ]);

  useEffect(() => {
    onPayloadChange?.(composePayload ?? draftPayload);
  }, [composePayload, draftPayload, onPayloadChange]);

  const canTeach = Boolean(
    phrase &&
      kind &&
      draftPayload &&
      canSaveDiscovery({
        kind,
        foodMode,
        concept,
        canonicalName: (canonicalName.trim() || phraseText).toLowerCase(),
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
        createNewModifier,
        newKey: newKey.trim(),
        newLabel: newLabel.trim(),
        preparationId,
        valueKey: valueKey.trim(),
        composeAlso,
        composeName: composeName.trim(),
      }) &&
      (!composeAlso || composePayload)
  );

  const selectedUnknown = useMemo(() => {
    const next = new Set<number>();
    for (const index of selected)
      if (remainingUnknown.has(index)) next.add(index);
    return next;
  }, [selected, remainingUnknown]);

  const remainingAfterTeach = useMemo(() => {
    const next = new Set(remainingUnknown);
    for (const index of selectedUnknown) next.delete(index);
    return next;
  }, [remainingUnknown, selectedUnknown]);

  const closesDiscovery =
    selectedUnknown.size > 0 && remainingAfterTeach.size === 0;

  async function saveSelection() {
    if (!phrase || !kind || !draftPayload || !canTeach) return;
    const preview = composePayload ?? draftPayload;
    if (!(await impact.confirm(preview))) return;

    let summary = "Taught";
    if (composeAlso && composePayload) {
      // Register the part word without closing; then create the composed food.
      const partResult = await apply.run(draftPayload, null);
      if (!partResult.success) return;
      const discoveryArg = closesDiscovery ? discoveryId : null;
      const composed = await apply.run(composePayload, discoveryArg);
      if (!composed.success) return;
      summary = composed.data?.summary ?? partResult.data?.summary ?? summary;
    } else {
      const discoveryArg = closesDiscovery ? discoveryId : null;
      const result = await apply.run(draftPayload, discoveryArg);
      if (!result.success) return;
      summary = result.data?.summary ?? summary;
    }

    if (
      draftPayload.type === "MAP_TO_CONCEPT" &&
      foodMode === "full" &&
      concept &&
      concept.status !== "VERIFIED"
    ) {
      await onApplyDecision(
        { type: "APPROVE_CONCEPT", conceptId: concept.id },
        null
      );
    }

    if (closesDiscovery) {
      clearFoodSession(discoveryId);
      onComplete(summary);
      return;
    }

    const nextTaught = new Set(taughtUnknown);
    for (const index of selectedUnknown) nextTaught.add(index);
    setTaughtUnknown(nextTaught);
    const still = new Set<number>();
    for (const index of unknownIndices)
      if (!nextTaught.has(index)) still.add(index);
    setStatusMessage(summary);
    selectRemaining(still);
  }

  async function flagLineForGrammar() {
    const payload: DecisionPayload = {
      type: "FLAG_GRAMMAR_REVIEW",
      phrase: span.text || phraseText || lineText,
      example: lineText,
    };
    if (!(await impact.confirm(payload))) return;
    const result = await apply.run(payload, null);
    if (result.success)
      setStatusMessage(result.data?.summary ?? "Flagged for grammar review");
  }

  const remainingLabels = [...remainingUnknown]
    .sort((a, b) => a - b)
    .map((index) => words[index]?.text ?? "")
    .filter(Boolean);

  return (
    <div className="flex flex-col gap-4">
      {impact.dialog}
      {statusMessage ? (
        <p role="status" className="text-sm text-success-900">
          {statusMessage}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-greyscale-900">
          Select words to teach, then choose what they are.
        </p>
        <div
          role="group"
          aria-label="Select words in this ingredient line"
          className="flex flex-wrap items-center gap-1 rounded-md bg-greyscale-50 p-2 ring-1 ring-greyscale-200"
        >
          {words.map((word) => {
            const isUnknown = unknownIndices.has(word.index);
            const isTaught = taughtUnknown.has(word.index);
            return word.selectable ? (
              <button
                key={word.index}
                type="button"
                aria-pressed={selected.has(word.index)}
                className={cn(
                  "rounded px-1.5 py-0.5 text-sm font-medium transition-colors",
                  selected.has(word.index)
                    ? "bg-greyscale-900 text-white"
                    : isTaught
                      ? "bg-success-100 text-success-900"
                      : isUnknown
                        ? "bg-amber-100 text-amber-950 hover:bg-amber-200"
                        : "bg-white text-greyscale-900 ring-1 ring-greyscale-200 hover:bg-greyscale-100"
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
        {remainingLabels.length > 0 ? (
          <p
            className="text-sm text-greyscale-700"
            data-testid="remaining-unknowns"
          >
            Still to teach:{" "}
            <span className="font-medium">{remainingLabels.join(", ")}</span>
          </p>
        ) : (
          <p
            className="text-sm text-success-900"
            data-testid="remaining-unknowns"
          >
            Every unknown word in this phrase has been taught.
          </p>
        )}
      </div>

      {phrase ? (
        <p className="text-sm text-greyscale-800">
          Selected: <span className="font-medium">&quot;{phrase.text}&quot;</span>
          <button
            type="button"
            className="ml-2 text-xs text-greyscale-600 underline"
            onClick={() => {
              setSelected(new Set());
              resetForm();
            }}
          >
            Clear
          </button>
        </p>
      ) : (
        <p className="text-sm text-greyscale-600">Click words to select them.</p>
      )}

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
        <div className="flex flex-col gap-3 border-t border-greyscale-200 pt-3">
          {kind === "FOOD" ? (
            <DiscoveryFoodFields
              phrase={phrase.text}
              mode={foodMode}
              onModeChange={(mode) => {
                setFoodMode(mode);
                setConcept(null);
              }}
              concept={concept}
              onConceptChange={setConcept}
              onSearch={onSearchConcepts}
              ingredientCuration={ingredientCuration}
              canonicalName={canonicalName}
              onCanonicalNameChange={setCanonicalName}
              pluralName={pluralName}
              onPluralNameChange={setPluralName}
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
          {kind === "FOOD_PART" ? (
            <DiscoveryFoodPartFields
              phrase={phrase.text}
              valueKey={valueKey}
              onValueKeyChange={setValueKey}
              composeAlso={composeAlso}
              onComposeAlsoChange={setComposeAlso}
              composeName={composeName}
              onComposeNameChange={setComposeName}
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
              onSearch={onSearchConcepts}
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
                <span>Also flag for grammar review</span>
              </label>
            </div>
          ) : null}
          {kind === "ATTRIBUTE" ? (
            <DiscoveryAttributeFields
              vocabulary={vocabulary}
              createNew={createNewModifier}
              onCreateNewChange={setCreateNewModifier}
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
            <DiscoveryPreparationFields
              vocabulary={vocabulary}
              createNew={createNewModifier}
              onCreateNewChange={setCreateNewModifier}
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
            <DiscoveryValueKeyFields
              kind={kind}
              vocabulary={vocabulary}
              createNew={createNewModifier}
              onCreateNewChange={setCreateNewModifier}
              valueKey={valueKey}
              onChange={setValueKey}
            />
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={!canTeach || apply.isPending || impact.isChecking}
              onClick={() => {
                void saveSelection();
              }}
            >
              {apply.isPending || impact.isChecking
                ? "Teaching…"
                : closesDiscovery
                  ? "Done"
                  : "Save"}{" "}
              {closesDiscovery ? (
                <kbd className="ml-2 text-xs" aria-hidden="true">
                  Enter
                </kbd>
              ) : null}
            </Button>
            {deferButton}
          </div>
          <InlineError message={apply.error} />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {deferButton}
        </div>
      )}

      <div className="border-t border-greyscale-200 pt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={apply.isPending || impact.isChecking}
          onClick={() => {
            void flagLineForGrammar();
          }}
        >
          Flag line for grammar review
        </Button>
      </div>
    </div>
  );
}

function buildDiscoveryPayload(input: {
  kind: LexiconKind;
  phrase: string;
  foodMode: FoodMode;
  concept: ConceptRef | null;
  canonicalName: string;
  plural: string | null;
  relationshipType: RelationshipType | "";
  relatedConcept: ConceptRef | null;
  relatedCreateName: string;
  attributeValueId: string;
  definitionId: string;
  createNewDefinition: boolean;
  newDefinitionKey: string;
  newDefinitionName: string;
  createNewModifier: boolean;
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
    if (input.foodMode === "existing" || input.foodMode === "full") {
      if (!input.concept) return null;
      return {
        type: "MAP_TO_CONCEPT",
        phrase: input.phrase,
        conceptId: input.concept.id,
        kind: "ALIAS",
      };
    }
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
    const plural = input.plural?.trim().toLowerCase() || null;
    return {
      type: "CREATE_CONCEPT",
      canonicalName: input.canonicalName.trim().toLowerCase(),
      phrase: input.phrase,
      relationships,
      plural,
    };
  }
  if (input.kind === "ATTRIBUTE") {
    if (input.createNewModifier) {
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
    if (input.createNewModifier) {
      if (!input.newKey || !input.newLabel) return null;
      return {
        type: "CLASSIFY_MODIFIER",
        token: input.phrase,
        role: "PREPARATION",
        newPreparation: { key: input.newKey, label: input.newLabel },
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
  if (input.kind === "FOOD_PART") {
    if (!input.valueKey) return null;
    return {
      type: "CLASSIFY_MODIFIER",
      token: input.phrase,
      role: "FOOD_PART",
      valueKey: input.valueKey,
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

function canSaveDiscovery(input: {
  kind: LexiconKind;
  foodMode: FoodMode;
  concept: ConceptRef | null;
  canonicalName: string;
  relationshipType: RelationshipType | "";
  relatedConcept: ConceptRef | null;
  relatedCreateName: string;
  attributeValueId: string;
  definitionId: string;
  createNewDefinition: boolean;
  newDefinitionKey: string;
  newDefinitionName: string;
  createNewModifier: boolean;
  newKey: string;
  newLabel: string;
  preparationId: string;
  valueKey: string;
  composeAlso?: boolean;
  composeName?: string;
}): boolean {
  if (input.kind === "COMMENT") return true;
  if (input.kind === "FOOD_PART") {
    if (!input.valueKey.trim()) return false;
    if (!input.composeAlso) return true;
    if (!input.composeName?.trim()) return false;
    if (!input.relationshipType) return false;
    const relatedName = input.relatedCreateName.trim();
    if (!input.relatedConcept && !relatedName) return false;
    if (
      relatedName &&
      relatedName.toLowerCase() === input.composeName.trim().toLowerCase()
    )
      return false;
    return true;
  }
  if (input.kind === "FOOD") {
    if (input.foodMode === "existing" || input.foodMode === "full")
      return Boolean(input.concept);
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
  if (input.kind === "ATTRIBUTE") {
    if (input.createNewModifier) {
      const hasDimension = input.createNewDefinition
        ? Boolean(input.newDefinitionKey && input.newDefinitionName)
        : Boolean(input.definitionId);
      return Boolean(hasDimension && input.newKey && input.newLabel);
    }
    return Boolean(input.attributeValueId);
  }
  if (input.kind === "PREPARATION") {
    if (input.createNewModifier)
      return Boolean(input.newKey && input.newLabel);
    return Boolean(input.preparationId);
  }
  return Boolean(input.valueKey);
}

/** Source food after "of {qty}" in yield-from lines ("Zest and juice of 1 orange" → "orange"). */
export function inferYieldSource(lineText: string): string | null {
  const match = /\bof\s+(.+)$/i.exec(lineText.trim());
  if (!match?.[1]) return null;
  const withoutParen = match[1].replace(/\([^)]*\)/g, " ").trim();
  const tokens = withoutParen.split(/\s+/).filter(Boolean);
  while (tokens.length > 0 && /^[\d¼½¾⅓⅔⅛⅜⅝⅞/]+$/u.test(tokens[0] ?? ""))
    tokens.shift();
  const source = tokens.join(" ").trim();
  return source || null;
}

function defaultPartRelationship(part: string): RelationshipType {
  const key = part.trim().toLowerCase();
  if (key === "juice" || key === "stock" || key === "broth")
    return "DERIVED_FROM";
  return "PART_OF";
}

function DiscoveryFoodPartFields({
  phrase,
  valueKey,
  onValueKeyChange,
  composeAlso,
  onComposeAlsoChange,
  composeName,
  onComposeNameChange,
  relationshipType,
  onRelationshipTypeChange,
  relatedConcept,
  onRelatedConceptChange,
  relatedCreateName,
  onRelatedCreateNameChange,
  relatedDraft,
  onRelatedDraftChange,
  onSearch,
}: {
  phrase: string;
  valueKey: string;
  onValueKeyChange: (value: string) => void;
  composeAlso: boolean;
  onComposeAlsoChange: (value: boolean) => void;
  composeName: string;
  onComposeNameChange: (value: string) => void;
  relationshipType: RelationshipType | "";
  onRelationshipTypeChange: (value: RelationshipType | "") => void;
  relatedConcept: ConceptRef | null;
  onRelatedConceptChange: (value: ConceptRef | null) => void;
  relatedCreateName: string;
  onRelatedCreateNameChange: (value: string) => void;
  relatedDraft: string;
  onRelatedDraftChange: (value: string) => void;
  onSearch: SearchConcepts;
}): ReactNode {
  const keyId = useId();
  const nameId = useId();
  const relationId = useId();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-greyscale-600">
        Composes with a source food (orange + zest → orange zest). Not an
        attribute and not a food by itself.
      </p>
      <div className="flex flex-col gap-1">
        <Label htmlFor={keyId}>Value key</Label>
        <Input
          id={keyId}
          value={valueKey}
          onChange={(event) => onValueKeyChange(event.target.value)}
          placeholder={toValueKey(phrase) || "zest"}
        />
      </div>
      <label className="flex items-start gap-2 text-sm text-greyscale-800">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={composeAlso}
          onChange={(event) => onComposeAlsoChange(event.target.checked)}
        />
        <span>Also create/link composed food for this line</span>
      </label>
      {composeAlso ? (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor={nameId}>Composed ingredient name</Label>
            <Input
              id={nameId}
              value={composeName}
              onChange={(event) => onComposeNameChange(event.target.value)}
              placeholder="orange zest"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={relationId}>Relationship</Label>
            <select
              id={relationId}
              className="h-9 rounded-md border border-greyscale-300 bg-white px-2 text-sm"
              value={relationshipType}
              onChange={(event) =>
                onRelationshipTypeChange(
                  event.target.value as RelationshipType | ""
                )
              }
            >
              <option value="">Choose relationship</option>
              {RELATIONSHIP_TYPES.map((type) => (
                <option key={type} value={type}>
                  {RELATIONSHIP_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
          {relationshipType ? (
            <ConceptPicker
              label="Related ingredient"
              value={relatedConcept}
              onChange={onRelatedConceptChange}
              onSearch={onSearch}
              allowCreate
              createName={relatedCreateName || null}
              onCreateNameChange={(name) =>
                onRelatedCreateNameChange(name ?? "")
              }
              onDraftNameChange={onRelatedDraftChange}
              placeholder="Search or type the source food"
              initialQuery={relatedDraft || relatedCreateName || undefined}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function DiscoveryFoodFields({
  phrase,
  mode,
  onModeChange,
  concept,
  onConceptChange,
  onSearch,
  ingredientCuration,
  canonicalName,
  onCanonicalNameChange,
  pluralName,
  onPluralNameChange,
  relationshipType,
  onRelationshipTypeChange,
  relatedConcept,
  onRelatedConceptChange,
  relatedCreateName,
  onRelatedCreateNameChange,
  relatedDraft,
  onRelatedDraftChange,
}: {
  phrase: string;
  mode: FoodMode;
  onModeChange: (mode: FoodMode) => void;
  concept: ConceptRef | null;
  onConceptChange: (value: ConceptRef | null) => void;
  onSearch: SearchConcepts;
  ingredientCuration?: IngredientCurationActions;
  canonicalName: string;
  onCanonicalNameChange: (value: string) => void;
  pluralName: string | null;
  onPluralNameChange: (value: string | null) => void;
  relationshipType: RelationshipType | "";
  onRelationshipTypeChange: (value: RelationshipType | "") => void;
  relatedConcept: ConceptRef | null;
  onRelatedConceptChange: (value: ConceptRef | null) => void;
  relatedCreateName: string;
  onRelatedCreateNameChange: (value: string) => void;
  relatedDraft: string;
  onRelatedDraftChange: (value: string) => void;
}): ReactNode {
  const nameId = useId();
  const pluralId = useId();
  const relationId = useId();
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
    if (mode !== "full" || !concept || !onLoadIngredient) {
      if (mode !== "full" || !concept) setCard(null);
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
        if (!cancelled) {
          setCard(null);
          setCardError("Could not load ingredient");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCard(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, concept, onLoadIngredient]);

  useEffect(() => {
    if (mode !== "full" || concept || !onCreateIngredient || !createName)
      return;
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
              plural: pluralName,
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
        const options = await onSearch(createName);
        if (cancelled) return;
        const exact = options.find(
          (option) =>
            option.canonicalName.toLowerCase() === createName.toLowerCase()
        );
        if (exact) {
          onModeChange("existing");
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
            onModeChange("existing");
            onConceptChange(exact);
            return;
          }
        } catch {
          /* ignore */
        }
        setCardError("Could not create ingredient");
      })
      .finally(() => {
        if (pendingCreateRef.current?.name === createName)
          pendingCreateRef.current = null;
        if (!cancelled) setIsCreating(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    mode,
    concept,
    createName,
    pluralName,
    onCreateIngredient,
    onConceptChange,
    onModeChange,
    onSearch,
  ]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["existing", "Existing"],
            ["quick", "Quick add"],
            ["full", "Full add"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            className={cn(
              "rounded-md px-2 py-1 text-xs font-medium",
              mode === value
                ? "bg-greyscale-900 text-white"
                : "bg-white ring-1 ring-greyscale-200"
            )}
            onClick={() => {
              pendingCreateRef.current = null;
              onModeChange(value);
              onConceptChange(null);
              setCard(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === "existing" ? (
        <ConceptPicker
          key={`existing-${phrase}`}
          label="Ingredient"
          value={concept}
          onChange={onConceptChange}
          onSearch={onSearch}
          initialQuery={phrase.toLowerCase()}
          placeholder={phrase || "Search ingredients"}
        />
      ) : null}

      {mode === "quick" ? (
        <>
          <p className="text-xs text-greyscale-600">
            Creates a proposed ingredient (needs review on Ingredients).
          </p>
          <div className="flex flex-col gap-1">
            <Label htmlFor={nameId}>Ingredient name</Label>
            <Input
              id={nameId}
              value={canonicalName}
              onChange={(event) => onCanonicalNameChange(event.target.value)}
            />
          </div>
          {pluralName ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={pluralId}>Plural</Label>
              <Input
                id={pluralId}
                value={pluralName}
                onChange={(event) =>
                  onPluralNameChange(event.target.value.trim() || null)
                }
              />
              <p className="text-xs text-greyscale-600">
                Filled because the selected phrase looked plural.
              </p>
            </div>
          ) : null}
          <div className="flex flex-col gap-1">
            <Label htmlFor={relationId}>Relationship</Label>
            <select
              id={relationId}
              className="h-9 rounded-md border border-greyscale-300 bg-white px-2 text-sm"
              value={relationshipType}
              onChange={(event) =>
                onRelationshipTypeChange(
                  event.target.value as RelationshipType | ""
                )
              }
            >
              <option value="">No relationship</option>
              {RELATIONSHIP_TYPES.map((type) => (
                <option key={type} value={type}>
                  {RELATIONSHIP_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
          {relationshipType ? (
            <ConceptPicker
              label="Related ingredient"
              value={relatedConcept}
              onChange={onRelatedConceptChange}
              onSearch={onSearch}
              allowCreate
              createName={relatedCreateName || null}
              onCreateNameChange={(name) =>
                onRelatedCreateNameChange(name ?? "")
              }
              onDraftNameChange={onRelatedDraftChange}
              placeholder="Search or type a new related food"
            />
          ) : null}
        </>
      ) : null}

      {mode === "full" ? (
        <p className="text-xs text-greyscale-600">
          Creates the ingredient, opens the full card to edit and approve, then
          maps “{phrase}” as a name.
        </p>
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

      {mode === "full" && card && canEditCard ? (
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
              onConceptChange({
                id: card.id,
                canonicalName: card.name,
                status: "VERIFIED",
              });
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
        </div>
      ) : null}
    </div>
  );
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

function DiscoveryAttributeFields({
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
  vocabulary: TeachVocabulary;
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
  const defId = useId();
  const keyId = useId();
  const labelId = useId();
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
                <Label htmlFor={`${defId}-name`}>Dimension name</Label>
                <Input
                  id={`${defId}-name`}
                  value={newDefinitionName}
                  placeholder="Form"
                  onChange={(event) =>
                    onNewDefinitionNameChange(event.target.value)
                  }
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${defId}-key`}>Dimension key</Label>
                <Input
                  id={`${defId}-key`}
                  value={newDefinitionKey}
                  placeholder="form"
                  onChange={(event) =>
                    onNewDefinitionKeyChange(
                      toValueKey(event.target.value) || event.target.value
                    )
                  }
                />
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-1">
              <Label htmlFor={defId}>Dimension</Label>
              <select
                id={defId}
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
                onNewKeyChange(
                  toValueKey(event.target.value) || event.target.value
                )
              }
            />
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-1">
          <Label htmlFor={valueId}>Attribute</Label>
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

function DiscoveryPreparationFields({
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
  vocabulary: TeachVocabulary;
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
                onNewKeyChange(
                  toValueKey(event.target.value) || event.target.value
                )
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

function DiscoveryValueKeyFields({
  kind,
  vocabulary,
  createNew,
  onCreateNewChange,
  valueKey,
  onChange,
}: {
  kind: "DEGREE" | "MEASUREMENT_MODIFIER" | "INSTRUCTION";
  vocabulary: TeachVocabulary;
  createNew: boolean;
  onCreateNewChange: (value: boolean) => void;
  valueKey: string;
  onChange: (value: string) => void;
}): ReactNode {
  const id = useId();
  const suggestions =
    kind === "DEGREE"
      ? vocabulary.degreeKeys
      : kind === "MEASUREMENT_MODIFIER"
        ? vocabulary.measurementModifierKeys
        : vocabulary.instructionKeys;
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
        ) : null}
      </div>
    </div>
  );
}

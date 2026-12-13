
import { type ReactNode, useId, useState } from "react";

import {
  Button,
  InlineSelect,
  Input,
  Label,
  UnderlineInput,
  cn,
} from "@peas/components";

import { InlineError, type MutationAction, useMutation } from "../shared";
import { useImpactConfirmation } from "../teach/impact-confirmation";
import { toValueKey } from "../teach/mention-annotator";
import type {
  ApplyDecisionResult,
  DecisionPayload,
  PreviewDecision,
  SearchConcepts,
  TeachVocabulary,
} from "../teach/types";

export const ENTRY_ROLES = [
  "FOOD",
  "ATTRIBUTE",
  "PREPARATION",
  "DEGREE",
  "MEASUREMENT_MODIFIER",
  "INSTRUCTION",
  "COMMENT",
  "FOOD_PART",
] as const;
export type EntryRole = (typeof ENTRY_ROLES)[number];

/** Roles the lexicon page can add or edit; ingredient names are curated on Ingredients. */
export const LEXICON_EDITABLE_ROLES = [
  "ATTRIBUTE",
  "PREPARATION",
  "DEGREE",
  "MEASUREMENT_MODIFIER",
  "INSTRUCTION",
  "COMMENT",
  "FOOD_PART",
] as const satisfies readonly EntryRole[];

export const ENTRY_ROLE_LABELS: Record<EntryRole, string> = {
  FOOD: "ingredient name",
  ATTRIBUTE: "attribute",
  PREPARATION: "preparation",
  DEGREE: "degree",
  MEASUREMENT_MODIFIER: "measure word",
  INSTRUCTION: "instruction",
  COMMENT: "comment",
  FOOD_PART: "part / product word",
};

const NAME_KINDS = [
  "CANONICAL",
  "ALIAS",
  "PLURAL",
  "REGIONAL",
  "ABBREVIATION",
  "VARIANT",
] as const;
type NameKind = (typeof NAME_KINDS)[number];

const ENTRY_STATUSES = ["ACTIVE", "PROPOSED", "DEPRECATED"] as const;
type EntryStatus = (typeof ENTRY_STATUSES)[number];

const STATUS_LABELS: Record<EntryStatus, string> = {
  ACTIVE: "active",
  PROPOSED: "proposed",
  DEPRECATED: "retired",
};

/** How a new attribute entry picks its meaning. */
export type AttributeTargetMode = "existing" | "new_value" | "new_dimension";

/** An entry as the editor works on it; `target` is the concept, attribute value, or preparation id, or the value key, depending on the role. */
export interface EntryDraft {
  text: string;
  role: EntryRole;
  target: string;
  /** The food's name for display when the target is a concept. */
  targetLabel: string;
  kind: NameKind;
  status: EntryStatus;
  /** New ATTRIBUTE entries only: existing value, new value on a known dimension, or a brand-new dimension. */
  attributeMode?: AttributeTargetMode;
  definitionId?: string;
  newDefinitionKey?: string;
  newDefinitionName?: string;
  newValueKey?: string;
  newValueLabel?: string;
}

/** Everything the lexicon page needs to edit entries; leave it out for a read-only page. */
export interface LexiconEditing {
  vocabulary: TeachVocabulary;
  onApplyDecision: MutationAction<
    [payload: DecisionPayload, discoveryId: string | null],
    ApplyDecisionResult
  >;
  onPreview?: PreviewDecision;
  onSearchConcepts: SearchConcepts;
}

/** The value keys a modifier role can point at, keeping a stored key the vocabulary no longer lists. */
function valueKeysFor(
  role: EntryRole,
  vocabulary: TeachVocabulary,
  current: string
): string[] {
  if (role === "COMMENT") {
    const keys = ["comment"];
    return current && !keys.includes(current) ? [current, ...keys] : keys;
  }
  if (role === "FOOD_PART") return current ? [current] : [];
  const keys =
    role === "DEGREE"
      ? vocabulary.degreeKeys
      : role === "MEASUREMENT_MODIFIER"
        ? vocabulary.measurementModifierKeys
        : role === "INSTRUCTION"
          ? vocabulary.instructionKeys
          : [];
  return current && !keys.includes(current) ? [current, ...keys] : keys;
}

/** The first target a role offers, used when the role changes. */
function defaultTarget(role: EntryRole, vocabulary: TeachVocabulary): string {
  if (role === "ATTRIBUTE") return vocabulary.attributeValues[0]?.id ?? "";
  if (role === "PREPARATION") return vocabulary.preparations[0]?.id ?? "";
  if (role === "FOOD" || role === "FOOD_PART") return "";
  return valueKeysFor(role, vocabulary, "")[0] ?? "";
}

/**
 * The EDIT_ENTRY decision for an edited entry.
 *
 * @example
 * editEntryPayload(entryId, { text: "finely", role: "DEGREE", target: "fine", status: "DEPRECATED", ... })
 * // { type: "EDIT_ENTRY", entryId, text: "finely", role: "DEGREE", valueKey: "fine", status: "DEPRECATED" }
 */
export function editEntryPayload(
  entryId: string,
  draft: EntryDraft
): DecisionPayload {
  return {
    type: "EDIT_ENTRY",
    entryId,
    text: draft.text.trim(),
    role: draft.role,
    status: draft.status,
    ...targetFields(draft),
  };
}

/**
 * The decision that adds a new entry: MAP_TO_CONCEPT for a food name (it also adds a generated plural), CLASSIFY_MODIFIER for everything else.
 *
 * @example
 * newEntryPayload({ text: "roughly", role: "DEGREE", target: "rough", ... }) // { type: "CLASSIFY_MODIFIER", token: "roughly", role: "DEGREE", valueKey: "rough" }
 * newEntryPayload({ text: "cooked", role: "ATTRIBUTE", attributeMode: "new_dimension", newDefinitionKey: "heat_treatment", ... })
 * // { type: "CLASSIFY_MODIFIER", token: "cooked", role: "ATTRIBUTE", newAttribute: { newDefinition: { key: "heat_treatment", name: "Heat treatment" }, key: "cooked", label: "Cooked" } }
 */
export function newEntryPayload(draft: EntryDraft): DecisionPayload {
  const text = draft.text.trim();
  if (draft.role === "FOOD")
    return {
      type: "MAP_TO_CONCEPT",
      phrase: text,
      conceptId: draft.target,
      kind: draft.kind,
    };
  if (draft.role === "ATTRIBUTE") {
    const created = newAttributeFields(draft);
    if (created) {
      return {
        type: "CLASSIFY_MODIFIER",
        token: text,
        role: "ATTRIBUTE",
        newAttribute: created,
      };
    }
  }
  return {
    type: "CLASSIFY_MODIFIER",
    token: text,
    role: draft.role,
    ...targetFields(draft),
  };
}

function newAttributeFields(draft: EntryDraft):
  | {
      definitionId?: string;
      newDefinition?: { key: string; name: string };
      key: string;
      label: string;
    }
  | null {
  const key = draft.newValueKey?.trim() ?? "";
  const label = draft.newValueLabel?.trim() ?? "";
  if (!key || !label) return null;
  if (draft.attributeMode === "new_dimension") {
    const definitionKey = draft.newDefinitionKey?.trim() ?? "";
    const definitionName = draft.newDefinitionName?.trim() ?? "";
    if (!definitionKey || !definitionName) return null;
    return {
      newDefinition: { key: definitionKey, name: definitionName },
      key,
      label,
    };
  }
  if (draft.attributeMode === "new_value") {
    if (!draft.definitionId) return null;
    return { definitionId: draft.definitionId, key, label };
  }
  return null;
}

function targetFields(draft: EntryDraft) {
  switch (draft.role) {
    case "FOOD":
      return { conceptId: draft.target, kind: draft.kind };
    case "ATTRIBUTE":
      return { attributeValueId: draft.target };
    case "PREPARATION":
      return { preparationId: draft.target };
    default:
      return { valueKey: draft.target };
  }
}

function draftIsComplete(draft: EntryDraft, isNew: boolean): boolean {
  if (!draft.text.trim()) return false;
  if (
    isNew &&
    draft.role === "ATTRIBUTE" &&
    (draft.attributeMode === "new_value" ||
      draft.attributeMode === "new_dimension")
  )
    return newAttributeFields(draft) !== null;
  return draft.target.length > 0;
}

function defaultAttributeDraft(
  vocabulary: TeachVocabulary,
  text: string
): Partial<EntryDraft> {
  const key = toValueKey(text);
  const label =
    text.trim().length > 0
      ? text.trim().charAt(0).toUpperCase() + text.trim().slice(1)
      : "";
  return {
    attributeMode:
      vocabulary.definitions.length === 0 ? "new_dimension" : "existing",
    target: vocabulary.attributeValues[0]?.id ?? "",
    definitionId: vocabulary.definitions[0]?.id ?? "",
    newDefinitionKey: "",
    newDefinitionName: "",
    newValueKey: key,
    newValueLabel: label,
  };
}

interface EntryEditorProps {
  /** The entry being edited, or null to add a new one. */
  entryId: string | null;
  initial: EntryDraft;
  editing: LexiconEditing;
  onDone: (message: string | null) => void;
}

/**
 * One lexicon entry as an editable sentence: "[text] is a [role] meaning [target], [status]". Saving previews the change and asks first when stored mentions would read differently.
 */
export function EntryEditor({
  entryId,
  initial,
  editing,
  onDone,
}: EntryEditorProps): ReactNode {
  const formId = useId();
  const [draft, setDraft] = useState<EntryDraft>(() =>
    entryId === null && initial.role === "ATTRIBUTE"
      ? { ...initial, ...defaultAttributeDraft(editing.vocabulary, initial.text) }
      : initial
  );
  const impact = useImpactConfirmation(editing.onPreview);
  const apply = useMutation(editing.onApplyDecision);
  const { vocabulary } = editing;
  const isNew = entryId === null;
  const update = (changes: Partial<EntryDraft>) =>
    setDraft((current) => ({ ...current, ...changes }));

  const canSave = draftIsComplete(draft, isNew);
  const creatingAttribute =
    isNew &&
    draft.role === "ATTRIBUTE" &&
    draft.attributeMode !== undefined &&
    draft.attributeMode !== "existing";

  async function handleSave() {
    if (!canSave) return;
    const payload = isNew
      ? newEntryPayload(draft)
      : editEntryPayload(entryId, draft);
    if (!(await impact.confirm(payload))) return;
    const result = await apply.run(payload, null);
    if (result.success) onDone(result.data?.summary ?? "Saved");
  }

  function syncAttributeText(text: string) {
    const previousKey = toValueKey(draft.text);
    const nextKey = toValueKey(text);
    const previousLabel = draft.text.trim();
    const capitalized =
      text.trim().length > 0
        ? text.trim().charAt(0).toUpperCase() + text.trim().slice(1)
        : "";
    update({
      text,
      newValueKey:
        !draft.newValueKey || draft.newValueKey === previousKey
          ? nextKey
          : draft.newValueKey,
      newValueLabel:
        !draft.newValueLabel || draft.newValueLabel === previousLabel
          ? capitalized
          : draft.newValueLabel,
    });
  }

  const label = isNew ? "New lexicon entry" : `Edit “${initial.text}”`;
  return (
    <form
      aria-label={label}
      className="flex flex-col gap-3 rounded-md bg-greyscale-50 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void handleSave();
      }}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-2 text-sm text-greyscale-800">
        <UnderlineInput
          id={`${formId}-text`}
          aria-label="Text"
          value={draft.text}
          placeholder="text"
          fitContent
          onChange={(event) => {
            if (creatingAttribute || (isNew && draft.role === "ATTRIBUTE"))
              syncAttributeText(event.target.value);
            else update({ text: event.target.value });
          }}
        />
        <span>is a</span>
        <InlineSelect
          aria-label="Role"
          value={draft.role}
          onChange={(event) => {
            const role = event.target.value as EntryRole;
            if (isNew && role === "ATTRIBUTE") {
              update({
                role,
                targetLabel: "",
                ...defaultAttributeDraft(vocabulary, draft.text),
              });
              return;
            }
            update({
              role,
              target: defaultTarget(role, vocabulary),
              targetLabel: "",
              attributeMode: undefined,
            });
          }}
        >
          {LEXICON_EDITABLE_ROLES.map((role) => (
            <option key={role} value={role}>
              {ENTRY_ROLE_LABELS[role]}
            </option>
          ))}
        </InlineSelect>
        {isNew && draft.role === "ATTRIBUTE" ? (
          <span>via</span>
        ) : (
          <span>meaning</span>
        )}
        {draft.role === "FOOD_PART" ? (
          <UnderlineInput
            id={`${formId}-part-key`}
            aria-label="Meaning"
            value={draft.target}
            placeholder="zest"
            fitContent
            onChange={(event) => update({ target: event.target.value })}
          />
        ) : isNew && draft.role === "ATTRIBUTE" ? (
          <InlineSelect
            aria-label="Attribute meaning"
            value={draft.attributeMode ?? "existing"}
            onChange={(event) =>
              update({
                attributeMode: event.target.value as AttributeTargetMode,
              })
            }
          >
            <option value="existing">existing value</option>
            <option value="new_value">new value</option>
            <option value="new_dimension">new dimension</option>
          </InlineSelect>
        ) : (
          <InlineSelect
            aria-label="Meaning"
            value={draft.target}
            onChange={(event) => update({ target: event.target.value })}
          >
            {draft.role === "ATTRIBUTE"
              ? vocabulary.attributeValues.map((value) => (
                  <option key={value.id} value={value.id}>
                    {value.definitionKey}: {value.label}
                  </option>
                ))
              : draft.role === "PREPARATION"
                ? vocabulary.preparations.map((preparation) => (
                    <option key={preparation.id} value={preparation.id}>
                      {preparation.label}
                    </option>
                  ))
                : valueKeysFor(draft.role, vocabulary, draft.target).map(
                    (key) => (
                      <option key={key} value={key}>
                        {key.replace(/_/g, " ")}
                      </option>
                    )
                  )}
          </InlineSelect>
        )}
        {isNew &&
        draft.role === "ATTRIBUTE" &&
        (draft.attributeMode ?? "existing") === "existing" ? (
          <>
            <span>meaning</span>
            <InlineSelect
              aria-label="Meaning"
              value={draft.target}
              onChange={(event) => update({ target: event.target.value })}
            >
              <option value="">Choose…</option>
              {vocabulary.attributeValues.map((value) => (
                <option key={value.id} value={value.id}>
                  {value.definitionKey}: {value.label}
                </option>
              ))}
            </InlineSelect>
          </>
        ) : null}
        {isNew ? null : (
          <>
            <span>,</span>
            <InlineSelect
              aria-label="Status"
              value={draft.status}
              onChange={(event) =>
                update({ status: event.target.value as EntryStatus })
              }
            >
              {ENTRY_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </InlineSelect>
          </>
        )}
      </div>
      {creatingAttribute ? (
        <AttributeCreateFields
          formId={formId}
          draft={draft}
          vocabulary={vocabulary}
          onChange={update}
        />
      ) : null}
      <div className="flex items-center gap-2">
        <Button
          type="submit"
          size="sm"
          disabled={!canSave || apply.isPending || impact.isChecking}
        >
          {impact.isChecking
            ? "Checking…"
            : apply.isPending
              ? "Saving…"
              : isNew
                ? "Add entry"
                : "Save"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => onDone(null)}
        >
          Cancel
        </Button>
      </div>
      <InlineError message={apply.error} />
      {impact.dialog}
    </form>
  );
}

function AttributeCreateFields({
  formId,
  draft,
  vocabulary,
  onChange,
}: {
  formId: string;
  draft: EntryDraft;
  vocabulary: TeachVocabulary;
  onChange: (changes: Partial<EntryDraft>) => void;
}): ReactNode {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {draft.attributeMode === "new_dimension" ? (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${formId}-definition-name`}>Dimension name</Label>
            <Input
              id={`${formId}-definition-name`}
              value={draft.newDefinitionName ?? ""}
              placeholder="e.g. Heat treatment"
              onChange={(event) => {
                const name = event.target.value;
                const previousKey = toValueKey(draft.newDefinitionName ?? "");
                onChange({
                  newDefinitionName: name,
                  newDefinitionKey:
                    !draft.newDefinitionKey ||
                    draft.newDefinitionKey === previousKey
                      ? toValueKey(name)
                      : draft.newDefinitionKey,
                });
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${formId}-definition-key`}>Dimension key</Label>
            <Input
              id={`${formId}-definition-key`}
              value={draft.newDefinitionKey ?? ""}
              placeholder="heat_treatment"
              onChange={(event) =>
                onChange({
                  newDefinitionKey:
                    toValueKey(event.target.value) || event.target.value,
                })
              }
            />
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-1 sm:col-span-2">
          <Label htmlFor={`${formId}-definition`}>Dimension</Label>
          <select
            id={`${formId}-definition`}
            className={cn(
              "h-9 rounded-md border border-greyscale-300 bg-white px-2 text-sm"
            )}
            value={draft.definitionId ?? ""}
            onChange={(event) => onChange({ definitionId: event.target.value })}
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
        <Label htmlFor={`${formId}-value-label`}>Value label</Label>
        <Input
          id={`${formId}-value-label`}
          value={draft.newValueLabel ?? ""}
          placeholder="Cooked"
          onChange={(event) => onChange({ newValueLabel: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${formId}-value-key`}>Value key</Label>
        <Input
          id={`${formId}-value-key`}
          value={draft.newValueKey ?? ""}
          placeholder="cooked"
          onChange={(event) =>
            onChange({
              newValueKey: toValueKey(event.target.value) || event.target.value,
            })
          }
        />
        <p className="text-xs text-greyscale-600">
          Lowercase snake_case ids stored in the lexicon.
        </p>
      </div>
    </div>
  );
}

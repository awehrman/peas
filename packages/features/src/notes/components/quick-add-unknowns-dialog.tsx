import {
  collectRemainingUnknownIngredients,
  type RemainingUnknownIngredient,
} from "./remaining-unknown-ingredients";

import { type ReactNode, useEffect, useId, useMemo, useState } from "react";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from "@peas/components";
import type { DecisionPayload } from "@peas/parser/v2";
import { Plus, X } from "lucide-react";

import { validateIngredientNames } from "../../ingredients/utils/validate-ingredient";
import {
  InlineError,
  type MutationAction,
  type MutationResult,
} from "../../shared";
import type {
  ApplyDecisionResult,
  SearchConcepts,
} from "../../teach/types";
import type { NoteDetail } from "../types";

export type QuickAddUnknowns = MutationAction<
  [payload: DecisionPayload, discoveryId: string | null],
  ApplyDecisionResult
>;

interface DraftRow extends RemainingUnknownIngredient {
  draftId: string;
}

interface QuickAddUnknownsDialogProps {
  note: NoteDetail;
  onApplyDecision: QuickAddUnknowns;
  /** Used when a name already exists: map the phrase onto that ingredient and close its Teach card. */
  onSearchConcepts?: SearchConcepts;
}

function toDraftRows(note: NoteDetail): DraftRow[] {
  return collectRemainingUnknownIngredients(note).map((row) => ({
    ...row,
    draftId: row.key,
  }));
}

function buildCreatePayload(row: DraftRow): DecisionPayload | null {
  const name = row.name.trim().toLowerCase();
  if (!name) return null;
  const plural = row.plural?.trim().toLowerCase() || null;
  if (plural && plural === name) return null;

  return {
    type: "CREATE_CONCEPT",
    canonicalName: name,
    phrase: name,
    relationships: [],
    plural,
    ...(row.mentionId ? { mentionId: row.mentionId } : {}),
  };
}

/**
 * Close a discovery only on the last batch row that still references it, so earlier adds do not resolve a multi-unknown card early.
 */
export function discoveryIdForRow(
  rows: readonly Pick<DraftRow, "openDiscoveryId">[],
  index: number
): string | null {
  const id = rows[index]?.openDiscoveryId ?? null;
  if (!id) return null;
  for (let later = index + 1; later < rows.length; later += 1) {
    if (rows[later]?.openDiscoveryId === id) return null;
  }
  return id;
}

/**
 * Curator control at the bottom of a note's ingredient list: preview unresolved phrases as new ingredients (singular name + plural when the source already looks plural), edit or drop rows, then add them.
 *
 * @example
 * <QuickAddUnknownsDialog note={note} onApplyDecision={onApplyDecision} onSearchConcepts={onSearchConcepts} />
 */
export function QuickAddUnknownsDialog({
  note,
  onApplyDecision,
  onSearchConcepts,
}: QuickAddUnknownsDialogProps): ReactNode {
  const titleId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [isPending, setIsPending] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const candidates = useMemo(
    () => collectRemainingUnknownIngredients(note),
    [note]
  );

  useEffect(() => {
    if (!isOpen) return;
    setRows(toDraftRows(note));
    setProgress(null);
    setError(null);
    setIsPending(false);
  }, [isOpen, note]);

  if (candidates.length === 0) return null;

  function updateRow(draftId: string, patch: Partial<DraftRow>): void {
    setRows((current) =>
      current.map((row) =>
        row.draftId === draftId ? { ...row, ...patch } : row
      )
    );
  }

  function removeRow(draftId: string): void {
    setRows((current) => current.filter((row) => row.draftId !== draftId));
  }

  const validationErrors = rows.map((row) =>
    validateIngredientNames(row.name, row.plural)
  );
  const hasValidationErrors = validationErrors.some(
    (errors) => Object.keys(errors).length > 0
  );
  const payloads = rows.map(buildCreatePayload);
  const canSubmit =
    rows.length > 0 &&
    !hasValidationErrors &&
    payloads.every((payload) => payload !== null);

  async function mapExisting(
    row: DraftRow,
    discoveryId: string | null
  ): Promise<MutationResult<ApplyDecisionResult>> {
    if (!onSearchConcepts)
      return { success: false, message: "Ingredient already exists" };

    const name = row.name.trim().toLowerCase();
    const options = await onSearchConcepts(name);
    const exact = options.find(
      (option) => option.canonicalName.toLowerCase() === name
    );
    if (!exact)
      return {
        success: false,
        message: `A food named “${name}” already exists, but it could not be found to link`,
      };

    const phrase = row.sourcePhrase.trim() || name;
    return onApplyDecision(
      {
        type: "MAP_TO_CONCEPT",
        phrase,
        conceptId: exact.id,
        kind: "ALIAS",
      },
      discoveryId
    );
  }

  async function handleConfirm(): Promise<void> {
    if (!canSubmit) return;
    setError(null);
    setIsPending(true);

    let added = 0;
    let linked = 0;

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index]!;
      const payload = payloads[index];
      if (!payload) continue;

      setProgress(`Adding ${index + 1} of ${rows.length}…`);
      let discoveryId = discoveryIdForRow(rows, index);
      let result: MutationResult<ApplyDecisionResult> = await onApplyDecision(
        payload,
        discoveryId
      );

      // Stale note cache can still pass a discovery that was already closed.
      if (
        !result.success &&
        discoveryId &&
        /already decided/i.test(result.message ?? "")
      ) {
        discoveryId = null;
        result = await onApplyDecision(payload, null);
      }

      if (result.success) {
        added += 1;
        continue;
      }

      const message = result.message ?? "Could not add ingredient";
      if (/already exists/i.test(message)) {
        result = await mapExisting(row, discoveryId);
        if (result.success) {
          linked += 1;
          continue;
        }
      }

      setIsPending(false);
      setProgress(null);
      setError(
        [
          added > 0 ? `Added ${added}.` : null,
          linked > 0 ? `Linked ${linked} that already exist.` : null,
          `${row.name}: ${result.message ?? message}`,
        ]
          .filter(Boolean)
          .join(" ")
      );
      return;
    }

    setIsPending(false);
    setProgress(null);
    setIsOpen(false);
  }

  return (
    <>
      <div className="mt-4 flex flex-col items-start gap-2 border-t border-greyscale-200 pt-4">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setIsOpen(true)}
        >
          <Plus aria-hidden="true" />
          Quick add remaining unknowns as ingredients
        </Button>
        <p className="text-xs text-greyscale-600">
          {candidates.length} unresolved{" "}
          {candidates.length === 1 ? "phrase" : "phrases"} on this note
        </p>
      </div>

      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          if (isPending) return;
          setIsOpen(open);
          if (!open) {
            setProgress(null);
            setError(null);
          }
        }}
      >
        <DialogContent
          className="flex max-h-[90vh] max-w-2xl flex-col gap-4 overflow-hidden"
          aria-labelledby={titleId}
        >
          <DialogHeader>
            <DialogTitle id={titleId}>
              Add remaining unknowns as ingredients
            </DialogTitle>
            <DialogDescription>
              Review each phrase before creating it. When the note already used a plural, the singular goes in Name and the plural stays in Plural. Singular phrases do not get an invented plural.
            </DialogDescription>
          </DialogHeader>

          {rows.length === 0 ? (
            <p className="text-sm text-greyscale-600">
              Nothing left to add. Remove fewer rows or cancel.
            </p>
          ) : (
            <ul className="flex flex-col gap-3 overflow-y-auto pr-1">
              {rows.map((row, index) => {
                const nameId = `${titleId}-name-${row.draftId}`;
                const pluralId = `${titleId}-plural-${row.draftId}`;
                const errors = validationErrors[index] ?? {};
                return (
                  <li
                    key={row.draftId}
                    className="flex flex-col gap-2 rounded-lg border border-greyscale-200 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs text-greyscale-600">
                        From note:{" "}
                        <span className="font-mono text-greyscale-800">
                          {row.sourcePhrase}
                        </span>
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${row.sourcePhrase}`}
                        disabled={isPending}
                        onClick={() => removeRow(row.draftId)}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <Label htmlFor={nameId}>Name</Label>
                        <Input
                          id={nameId}
                          value={row.name}
                          disabled={isPending}
                          aria-invalid={Boolean(errors.name)}
                          onChange={(event) =>
                            updateRow(row.draftId, {
                              name: event.target.value,
                            })
                          }
                        />
                        {errors.name ? (
                          <p className="text-xs text-error-700">{errors.name}</p>
                        ) : null}
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor={pluralId}>Plural (optional)</Label>
                        <Input
                          id={pluralId}
                          value={row.plural ?? ""}
                          disabled={isPending}
                          aria-invalid={Boolean(errors.plural)}
                          onChange={(event) =>
                            updateRow(row.draftId, {
                              plural: event.target.value.trim()
                                ? event.target.value
                                : null,
                            })
                          }
                        />
                        {errors.plural ? (
                          <p className="text-xs text-error-700">
                            {errors.plural}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <InlineError message={error} />
          {progress ? (
            <p className="text-sm text-greyscale-700" aria-live="polite">
              {progress}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={isPending}
              onClick={() => setIsOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!canSubmit || isPending}
              onClick={() => {
                void handleConfirm();
              }}
            >
              {isPending
                ? (progress ?? "Adding…")
                : `Add ${rows.length} ingredient${rows.length === 1 ? "" : "s"}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

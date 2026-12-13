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
import { X } from "lucide-react";

import { validateIngredientNames } from "../ingredients/utils/validate-ingredient";
import { splitIngredientNames } from "../notes/components/remaining-unknown-ingredients";
import {
  InlineError,
  type MutationAction,
  type MutationResult,
} from "../shared";
import type {
  ApplyDecisionResult,
  SearchConcepts,
  TeachDiscovery,
} from "./types";

export type QuickAddDiscoveries = MutationAction<
  [payload: DecisionPayload, discoveryId: string | null],
  ApplyDecisionResult
>;

interface DraftRow {
  draftId: string;
  discoveryId: string;
  sourcePhrase: string;
  name: string;
  plural: string | null;
}

interface QuickAddDiscoveriesDialogProps {
  open: boolean;
  discoveries: TeachDiscovery[];
  onOpenChange: (open: boolean) => void;
  onApplyDecision: QuickAddDiscoveries;
  onSearchConcepts?: SearchConcepts;
  onComplete?: (summary: string) => void;
}

/**
 * Phrase for an Ingredients discovery: payload.phrase, else the queue title.
 */
export function foodPhraseFromDiscovery(
  item: TeachDiscovery
): string | null {
  if (item.type !== "UNKNOWN_FOOD_PHRASE") return null;
  const payload = item.payload;
  if (payload && typeof payload === "object" && "phrase" in payload) {
    const phrase = (payload as { phrase: unknown }).phrase;
    if (typeof phrase === "string" && phrase.trim()) return phrase.trim();
  }
  const title = item.title.trim();
  return title || null;
}

function toDraftRows(discoveries: readonly TeachDiscovery[]): DraftRow[] {
  return discoveries.flatMap((item) => {
    const sourcePhrase = foodPhraseFromDiscovery(item);
    if (!sourcePhrase) return [];
    const { name, plural } = splitIngredientNames(sourcePhrase);
    return [
      {
        draftId: item.id,
        discoveryId: item.id,
        sourcePhrase,
        name,
        plural,
      },
    ];
  });
}

function buildCreatePayload(row: DraftRow): DecisionPayload | null {
  const name = row.name.trim().toLowerCase();
  if (!name) return null;
  const plural = row.plural?.trim().toLowerCase() || null;
  if (plural && plural === name) return null;

  return {
    type: "CREATE_CONCEPT",
    canonicalName: name,
    phrase: row.sourcePhrase.trim() || name,
    relationships: [],
    plural,
  };
}

/**
 * Review selected Ingredients discoveries, then create each as a proposed ingredient (or map onto an existing one).
 */
export function QuickAddDiscoveriesDialog({
  open,
  discoveries,
  onOpenChange,
  onApplyDecision,
  onSearchConcepts,
  onComplete,
}: QuickAddDiscoveriesDialogProps): ReactNode {
  const titleId = useId();
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [isPending, setIsPending] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const discoveryKey = useMemo(
    () => discoveries.map((item) => item.id).join(","),
    [discoveries]
  );

  useEffect(() => {
    if (!open) return;
    setRows(toDraftRows(discoveries));
    setProgress(null);
    setError(null);
    setIsPending(false);
  }, [open, discoveryKey, discoveries]);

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
    discoveryId: string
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

    return onApplyDecision(
      {
        type: "MAP_TO_CONCEPT",
        phrase: row.sourcePhrase.trim() || name,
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
      let result: MutationResult<ApplyDecisionResult> = await onApplyDecision(
        payload,
        row.discoveryId
      );

      if (result.success) {
        added += 1;
        continue;
      }

      const message = result.message ?? "Could not add ingredient";
      if (/already exists/i.test(message)) {
        result = await mapExisting(row, row.discoveryId);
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
    onOpenChange(false);
    const parts = [
      added > 0
        ? `Added ${added} ingredient${added === 1 ? "" : "s"}`
        : null,
      linked > 0
        ? `linked ${linked} that already ${linked === 1 ? "exists" : "exist"}`
        : null,
    ].filter(Boolean);
    onComplete?.(parts.join("; ") || "Done");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isPending) return;
        onOpenChange(next);
        if (!next) {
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
            Quick add ingredients
          </DialogTitle>
          <DialogDescription>
            Review each selected Ingredients discovery before creating it. When the phrase already looks plural, the singular goes in Name and the plural stays in Plural.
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
                      From queue:{" "}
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
                      <Label htmlFor={pluralId}>Plural</Label>
                      <Input
                        id={pluralId}
                        value={row.plural ?? ""}
                        disabled={isPending}
                        placeholder="optional"
                        aria-invalid={Boolean(errors.plural)}
                        onChange={(event) =>
                          updateRow(row.draftId, {
                            plural: event.target.value || null,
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
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!canSubmit || isPending}
            onClick={() => void handleConfirm()}
          >
            {isPending
              ? "Adding…"
              : `Add ${rows.length} ingredient${rows.length === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

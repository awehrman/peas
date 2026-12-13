import {
  IngredientPicker,
  type SearchIngredients,
} from "./ingredient-picker";

import { type ReactNode, useState } from "react";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@peas/components";

import {
  InlineError,
  type MutationAction,
  useMutation,
} from "../../shared";
import { useImpactConfirmation } from "../../teach/impact-confirmation";
import type {
  ApplyDecisionResult,
  DecisionPayload,
  PreviewDecision,
} from "../../teach/types";
import type { IngredientOption } from "../types";

export type MergeIngredient = MutationAction<
  [payload: DecisionPayload, discoveryId: string | null],
  ApplyDecisionResult
>;

interface MergeIngredientDialogProps {
  /** The ingredient being absorbed (goes away; its names become aliases of the survivor). */
  ingredient: { id: string; name: string };
  onSearch: SearchIngredients;
  onMerge: MergeIngredient;
  onPreview?: PreviewDecision;
  /** Called with the surviving ingredient id after a successful merge. */
  onMerged?: (survivorId: string) => void;
  disabled?: boolean;
}

/**
 * Merges this ingredient into another: names, mentions, and relationships move to the one you pick; this card is retired.
 */
export function MergeIngredientDialog({
  ingredient,
  onSearch,
  onMerge,
  onPreview,
  onMerged,
  disabled = false,
}: MergeIngredientDialogProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const [survivor, setSurvivor] = useState<IngredientOption | null>(null);
  const merge = useMutation(onMerge);
  const impact = useImpactConfirmation(onPreview);

  function handleOpenChange(open: boolean) {
    setIsOpen(open);
    if (!open) {
      setSurvivor(null);
      merge.clearError();
    }
  }

  async function handleMerge() {
    if (!survivor) return;
    const payload: DecisionPayload = {
      type: "MERGE_CONCEPTS",
      survivorId: survivor.id,
      mergedId: ingredient.id,
    };
    if (!(await impact.confirm(payload))) return;
    const result = await merge.run(payload, null);
    if (!result.success) return;
    handleOpenChange(false);
    onMerged?.(survivor.id);
  }

  return (
    <>
      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="font-normal text-greyscale-600 hover:text-primary-700"
            disabled={disabled}
          >
            Merge into…
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Merge “{ingredient.name}” into…</DialogTitle>
            <DialogDescription>
              Pick the ingredient that should keep the card. “{ingredient.name}” becomes an alternate name of that ingredient; mentions and relationships move over, and this entry is retired.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <IngredientPicker
              label="Keep this ingredient"
              selected={survivor ? [survivor] : []}
              onChange={(selected) => setSurvivor(selected[0] ?? null)}
              onSearch={onSearch}
              excludeId={ingredient.id}
              autoFocus
              limit={8}
            />
            <InlineError message={merge.error} />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => handleOpenChange(false)}
              disabled={merge.isPending || impact.isChecking}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                void handleMerge();
              }}
              disabled={!survivor || merge.isPending || impact.isChecking}
            >
              {merge.isPending || impact.isChecking
                ? "Merging…"
                : "Merge"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {impact.dialog}
    </>
  );
}

import { suggestedComponentName } from "../suggested-component-name";
import type { NoteComponent, NoteDetail, NoteIngredientLine } from "../types";

import type { ReactNode } from "react";
import { useId, useState } from "react";

import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from "@peas/components";

import { AppLink } from "../../app-navigation";
import {
  IngredientPicker,
  type SearchIngredients,
} from "../../ingredients/components/ingredient-picker";
import type { IngredientOption } from "../../ingredients/types";
import { InlineError, type MutationAction, useMutation } from "../../shared";

export type MarkNoteComponent = MutationAction<
  [
    input: {
      noteId: string;
      blockIndex: number;
      conceptId?: string | null;
      name?: string | null;
      linkRecipe?: boolean;
    },
  ],
  { conceptId: string; conceptName: string } | null
>;

export type UnmarkNoteComponent = MutationAction<[id: string], { noteId: string | null }>;

interface MarkComposedBlockControlsProps {
  note: NoteDetail;
  blockIndex: number;
  lines: NoteIngredientLine[];
  component: NoteComponent | undefined;
  onMark: MarkNoteComponent;
  onUnmark: UnmarkNoteComponent;
  onSearch: SearchIngredients;
  /** Prefill from structure review / deep link (e.g. "Cumberland sauce"). */
  initialName?: string | null;
  /** Open the mark dialog on mount (deep link from structure review). */
  defaultOpen?: boolean;
  /** Called after a successful mark when opened via deep link. */
  onMarked?: () => void;
}

/**
 * Badge + unmark when the block is already a component; otherwise a control to mark it.
 */
export function MarkComposedBlockControls({
  note,
  blockIndex,
  lines,
  component,
  onMark,
  onUnmark,
  onSearch,
  initialName,
  defaultOpen = false,
  onMarked,
}: MarkComposedBlockControlsProps): ReactNode {
  const unmark = useMutation(onUnmark);

  if (component) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-sm bg-secondary-50 px-1.5 py-0.5 text-xs text-secondary-700">
          Defines{" "}
          <AppLink
            href={`/ingredients?id=${component.conceptId}`}
            className="font-medium text-primary hover:underline"
          >
            {component.conceptName}
          </AppLink>
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={unmark.isPending}
          onClick={() => {
            void unmark.run(component.id);
          }}
        >
          {unmark.isPending ? "Removing…" : "Remove mark"}
        </Button>
        <InlineError message={unmark.error} />
      </div>
    );
  }

  return (
    <MarkComposedBlockDialog
      note={note}
      blockIndex={blockIndex}
      lines={lines}
      onMark={onMark}
      onSearch={onSearch}
      initialName={initialName}
      defaultOpen={defaultOpen}
      onMarked={onMarked}
    />
  );
}

function MarkComposedBlockDialog({
  note,
  blockIndex,
  lines,
  onMark,
  onSearch,
  initialName,
  defaultOpen = false,
  onMarked,
}: {
  note: NoteDetail;
  blockIndex: number;
  lines: NoteIngredientLine[];
  onMark: MarkNoteComponent;
  onSearch: SearchIngredients;
  initialName?: string | null;
  defaultOpen?: boolean;
  onMarked?: () => void;
}): ReactNode {
  const titleId = useId();
  const nameId = useId();
  const linkId = useId();
  const heading = lines.find((line) => line.lineKind === "SECTION_HEADING");
  const suggested =
    (initialName?.trim() ||
      (heading ? suggestedComponentName(heading.reference) : "")) ||
    "";
  const [open, setOpen] = useState(defaultOpen);
  const [name, setName] = useState(suggested);
  const [selected, setSelected] = useState<IngredientOption[]>([]);
  const [linkRecipe, setLinkRecipe] = useState(Boolean(note.recipeId));
  const mark = useMutation(onMark);

  function openDialog(): void {
    setName(suggested);
    setSelected([]);
    setLinkRecipe(Boolean(note.recipeId));
    mark.clearError();
    setOpen(true);
  }

  async function handleSubmit(): Promise<void> {
    const existing = selected[0];
    const result = await mark.run({
      noteId: note.id,
      blockIndex,
      conceptId: existing?.id ?? null,
      name: existing ? null : name.trim() || null,
      linkRecipe: Boolean(note.recipeId) && linkRecipe,
    });
    if (result.success) {
      setOpen(false);
      onMarked?.();
    }
  }

  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={openDialog}>
        Mark as composed
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) setOpen(false);
        }}
      >
        <DialogContent aria-labelledby={titleId}>
          <DialogHeader>
            <DialogTitle id={titleId}>Mark block as composed food</DialogTitle>
            <DialogDescription>
              Links this ingredient group to a composed food (for example a sauce
              section). Creates the food when the name is new.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={nameId}>Name</Label>
              <Input
                id={nameId}
                value={name}
                disabled={selected.length > 0 || mark.isPending}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Cumberland sauce"
              />
            </div>
            <IngredientPicker
              label="Or link an existing food"
              selected={selected}
              onChange={setSelected}
              onSearch={onSearch}
              multiple={false}
              limit={8}
            />
            {note.recipeId ? (
              <div className="flex items-start gap-2">
                <Checkbox
                  id={linkId}
                  checked={linkRecipe}
                  disabled={mark.isPending}
                  onCheckedChange={(checked) =>
                    setLinkRecipe(checked === true)
                  }
                />
                <Label htmlFor={linkId} className="font-normal leading-snug">
                  Also set this note&apos;s recipe as the food&apos;s composed
                  recipe
                </Label>
              </div>
            ) : null}
            <InlineError message={mark.error} />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={mark.isPending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={
                mark.isPending ||
                (selected.length === 0 && name.trim().length === 0)
              }
              onClick={() => {
                void handleSubmit();
              }}
            >
              {mark.isPending ? "Saving…" : "Mark block"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

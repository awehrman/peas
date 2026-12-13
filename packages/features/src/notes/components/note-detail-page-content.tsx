import {
  type MarkNoteComponent,
  MarkComposedBlockControls,
  type UnmarkNoteComponent,
} from "./mark-composed-block-dialog";
import { NoteStatusBadge } from "./note-status-badge";
import {
  type EnsureGrammarReview,
  NoteIngredientLineDisplay,
} from "./note-line-display";
import {
  QuickAddUnknownsDialog,
  type QuickAddUnknowns,
} from "./quick-add-unknowns-dialog";
import type { SearchConcepts } from "../../teach/types";

import type { ReactNode } from "react";
import { useId, useMemo, useState } from "react";

import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Textarea,
  buttonVariants,
  cn,
} from "@peas/components";
import { ArrowLeft, CookingPot, Pencil, RefreshCw } from "lucide-react";

import { AppLink, useAppNavigation } from "../../app-navigation";
import type { SearchIngredients } from "../../ingredients/components/ingredient-picker";
import {
  type CategoryActions,
  CategoryChips,
} from "../../import-integrity/components/category-chips";
import {
  type RecheckUrl,
  SourceList,
} from "../../import-integrity/components/source-list";
import {
  InlineError,
  type MutationAction,
  formatDate,
  useMutation,
} from "../../shared";
import { suggestedComponentName } from "../suggested-component-name";
import type { NoteDetail } from "../types";

export type UpdateNoteContent = MutationAction<
  [noteId: string, content: string],
  { message?: string | null; parserVersion?: string | null; lineCount?: number | null }
>;

export type ReparseNote = MutationAction<
  [noteId: string],
  { message?: string | null; parserVersion?: string | null; lineCount?: number | null }
>;

export type { MarkNoteComponent, UnmarkNoteComponent };

interface NoteDetailPageContentProps extends CategoryActions {
  note: NoteDetail;
  onPromoteToRecipe?: MutationAction<[noteId: string], { recipeId: string }>;
  onRecheckUrl?: RecheckUrl;
  onUpdateNoteContent?: UpdateNoteContent;
  onReparseNote?: ReparseNote;
  onEnsureGrammarReview?: EnsureGrammarReview;
  /** Curator-only: create ingredients from unresolved phrases on this note. */
  onApplyDecision?: QuickAddUnknowns;
  onSearchConcepts?: SearchConcepts;
  /** Curator-only: mark/unmark ingredient blocks as composed foods. */
  onMarkNoteComponent?: MarkNoteComponent;
  onUnmarkNoteComponent?: UnmarkNoteComponent;
  onSearchIngredients?: SearchIngredients;
  /** Deep link from structure review: open mark-composed with this name. */
  composeName?: string | null;
  /** Clear the compose deep link after mark or dismiss. */
  onComposeConsumed?: () => void;
}

function blockIndexForCompose(
  note: NoteDetail,
  composeName: string
): number | null {
  const needle = composeName.trim().toLowerCase();
  if (!needle) return null;
  const marked = new Set(note.components.map((row) => row.blockIndex));
  const unmarked = note.ingredientBlocks.filter(
    (block) => !marked.has(block.blockIndex)
  );
  const byHeading = unmarked.find((block) =>
    block.lines.some((line) => {
      if (line.lineKind !== "SECTION_HEADING") return false;
      return (
        suggestedComponentName(line.reference).toLowerCase() === needle ||
        line.reference.toLowerCase().includes(needle)
      );
    })
  );
  if (byHeading) return byHeading.blockIndex;
  if (unmarked.length === 1) return unmarked[0]!.blockIndex;
  return null;
}

export function NoteDetailPageContent({
  note,
  onPromoteToRecipe,
  onRecheckUrl,
  onUpdateNoteContent,
  onReparseNote,
  onEnsureGrammarReview,
  onApplyDecision,
  onSearchConcepts,
  onMarkNoteComponent,
  onUnmarkNoteComponent,
  onSearchIngredients,
  composeName = null,
  onComposeConsumed,
  ...categoryActions
}: NoteDetailPageContentProps): ReactNode {
  const heroImage = note.images[0];
  const hasIngredients = note.ingredientBlocks.length > 0;
  const canEdit = Boolean(onUpdateNoteContent);
  const canMarkComponents = Boolean(
    onMarkNoteComponent && onUnmarkNoteComponent && onSearchIngredients
  );
  const componentsByBlock = useMemo(() => {
    const map = new Map(
      note.components.map((component) => [component.blockIndex, component])
    );
    return map;
  }, [note.components]);
  const composeTargetBlock = useMemo(
    () =>
      composeName && canMarkComponents
        ? blockIndexForCompose(note, composeName)
        : null,
    [composeName, canMarkComponents, note]
  );
  const [isEditing, setIsEditing] = useState(false);
  const [contentText, setContentText] = useState("");
  const contentId = useId();
  const save = useMutation(onUpdateNoteContent);
  const reparse = useMutation(onReparseNote);

  function startEditing(): void {
    setContentText(note.html);
    save.clearError();
    setIsEditing(true);
  }

  function cancelEditing(): void {
    setIsEditing(false);
    save.clearError();
  }

  async function handleSave(): Promise<void> {
    const result = await save.run(note.id, contentText);
    if (result.success) setIsEditing(false);
  }

  const activeInstructions = note.instructions.filter(
    (instruction) =>
      instruction.isActive || instruction.lineKind === "SECTION_HEADING"
  );

  return (
    <article className="flex max-w-5xl flex-col gap-6">
      <AppLink
        href="/notes"
        className="inline-flex items-center gap-1 text-sm text-greyscale-600 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All notes
      </AppLink>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold text-greyscale-900">
            {note.title || "Untitled note"}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-greyscale-600">
            <NoteStatusBadge
              status={note.status}
              duplicateConfidence={note.duplicateConfidence}
            />
            <span>Imported {formatDate(note.createdAt)}</span>
            {note.evernote?.notebook ? (
              <span>Notebook: {note.evernote.notebook}</span>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onReparseNote && !isEditing ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={reparse.isPending}
              onClick={() => {
                void reparse.run(note.id);
              }}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {reparse.isPending
                ? "Reparsing…"
                : `Reparse with ${note.currentParserVersion}`}
            </Button>
          ) : null}
          {canEdit ? (
            isEditing ? null : (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Edit note text"
                onClick={startEditing}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </Button>
            )
          ) : null}
          <RecipeAction note={note} onPromoteToRecipe={onPromoteToRecipe} />
        </div>
      </header>

      <InlineError message={reparse.error} />

      {note.archivedAt ? (
        <Alert>
          <AlertTitle>Archived</AlertTitle>
          <AlertDescription>
            {note.archivedReason ?? "This note was archived."} Its data is kept,
            and the decision can be undone on the import page.
            {note.supersededById ? (
              <>
                {" "}
                <AppLink
                  href={`/notes/${note.supersededById}`}
                  className="text-primary hover:underline"
                >
                  Open the kept note
                </AppLink>
              </>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {note.pendingDuplicateIds.length > 0 ? (
        <Alert>
          <AlertTitle>Possible duplicate</AlertTitle>
          <AlertDescription>
            This note looks like one already imported.{" "}
            <AppLink
              href={`/import/duplicates/${note.pendingDuplicateIds[0]}`}
              className="text-primary hover:underline"
            >
              Compare and decide
            </AppLink>
          </AlertDescription>
        </Alert>
      ) : null}

      {note.errorMessage && note.pendingDuplicateIds.length === 0 ? (
        <Alert variant="destructive">
          <AlertTitle>Import error</AlertTitle>
          <AlertDescription>{note.errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {note.parsingErrorCount > 0 && !isEditing ? (
        <Alert>
          <AlertTitle>Parsing errors</AlertTitle>
          <AlertDescription>
            {note.parsingErrorCount} ingredient{" "}
            {note.parsingErrorCount === 1 ? "line" : "lines"} could not be
            parsed. Click a red line to open it in Teach.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid items-start gap-6 md:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-6">
          {isEditing ? (
            <Card className="h-fit gap-3 py-4">
              <CardHeader className="gap-2 px-4">
                <CardTitle>
                  <h2>Edit note text</h2>
                </CardTitle>
                <p className="text-sm text-greyscale-600">
                  Edit the stored note content. Blank lines separate ingredient groups; a line on its own (10+ characters) is filed as an instruction. On save, lines are refiled and ingredients are reparsed.
                </p>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 px-4">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor={contentId}
                    className="text-sm font-medium text-greyscale-800"
                  >
                    Note content
                  </label>
                  <Textarea
                    id={contentId}
                    value={contentText}
                    spellCheck
                    rows={24}
                    className="font-mono text-sm whitespace-pre"
                    onChange={(event) => setContentText(event.target.value)}
                  />
                </div>
                <InlineError message={save.error} />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={save.isPending}
                    onClick={() => {
                      void handleSave();
                    }}
                  >
                    {save.isPending ? "Saving…" : "Save and reparse"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={save.isPending}
                    onClick={cancelEditing}
                  >
                    Cancel
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              <Card className="h-fit gap-3 py-4">
                <CardHeader className="gap-2 px-4">
                  <CardTitle>
                    <h2>Ingredients</h2>
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-4">
                  {hasIngredients ? (
                    <div className="flex flex-col gap-5">
                      {composeName && canMarkComponents ? (
                        <p
                          role="status"
                          className="rounded-md bg-secondary-50 px-3 py-2 text-sm text-secondary-900"
                        >
                          {composeTargetBlock !== null ? (
                            <>
                              Marking group {composeTargetBlock + 1} as composed
                              food “{composeName}”.
                            </>
                          ) : (
                            <>
                              Pick an ingredient group below to mark as composed
                              food “{composeName}”.
                            </>
                          )}
                        </p>
                      ) : null}
                      {note.ingredientBlocks.map((block) => {
                        const visibleLines = block.lines.filter(
                          (line) =>
                            line.isActive || line.lineKind === "SECTION_HEADING"
                        );
                        if (visibleLines.length === 0) return null;
                        const component = componentsByBlock.get(block.blockIndex);
                        return (
                          <div
                            key={block.blockIndex}
                            className="flex flex-col gap-1.5"
                          >
                            {canMarkComponents ? (
                              <MarkComposedBlockControls
                                note={note}
                                blockIndex={block.blockIndex}
                                lines={visibleLines}
                                component={component}
                                onMark={onMarkNoteComponent!}
                                onUnmark={onUnmarkNoteComponent!}
                                onSearch={onSearchIngredients!}
                                initialName={composeName}
                                defaultOpen={
                                  composeTargetBlock === block.blockIndex
                                }
                                onMarked={onComposeConsumed}
                              />
                            ) : component ? (
                              <p className="text-xs text-secondary-700">
                                Defines{" "}
                                <AppLink
                                  href={`/ingredients?id=${component.conceptId}`}
                                  className="font-medium text-primary hover:underline"
                                >
                                  {component.conceptName}
                                </AppLink>
                              </p>
                            ) : null}
                            <ul
                              aria-label={`Ingredient group ${block.blockIndex + 1}`}
                              className="flex flex-col gap-0.5"
                            >
                              {visibleLines.map((line) =>
                                line.lineKind === "SECTION_HEADING" ? (
                                  <SectionHeadingItem
                                    key={line.id}
                                    text={line.reference}
                                  />
                                ) : (
                                  <NoteIngredientLineDisplay
                                    key={line.id}
                                    line={line}
                                    onEnsureGrammarReview={
                                      onEnsureGrammarReview
                                    }
                                  />
                                )
                              )}
                            </ul>
                          </div>
                        );
                      })}
                      {onApplyDecision ? (
                        <QuickAddUnknownsDialog
                          note={note}
                          onApplyDecision={onApplyDecision}
                          onSearchConcepts={onSearchConcepts}
                        />
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-sm text-greyscale-600">
                      No ingredient lines were found.
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card className="h-fit">
                <CardHeader>
                  <CardTitle>
                    <h2>Instructions</h2>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {activeInstructions.length > 0 ? (
                    <ol className="list-decimal space-y-2 pl-5">
                      {activeInstructions.map((instruction) =>
                        instruction.lineKind === "SECTION_HEADING" ? (
                          <SectionHeadingItem
                            key={instruction.id}
                            text={instruction.text}
                            className="-ml-5 list-none"
                          />
                        ) : (
                          <li key={instruction.id}>{instruction.text}</li>
                        )
                      )}
                    </ol>
                  ) : (
                    <p className="text-sm text-greyscale-600">
                      No instructions were found.
                    </p>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>

        <aside className="flex flex-col gap-6" aria-label="Note details">
          {heroImage ? (
            <img
              src={heroImage.url}
              alt={note.title ? `Photo of ${note.title}` : "Recipe photo"}
              className="max-h-[28rem] w-full rounded-lg object-cover"
              loading="lazy"
            />
          ) : null}
          <SourcesCard note={note} onRecheckUrl={onRecheckUrl} />
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Categories</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <CategoryChips
                memberships={note.categories}
                {...categoryActions}
              />
            </CardContent>
          </Card>
          <TaxonomyCard title="Tags" items={note.tags} />
        </aside>
      </div>
    </article>
  );
}

function RecipeAction({
  note,
  onPromoteToRecipe,
}: Pick<NoteDetailPageContentProps, "note" | "onPromoteToRecipe">): ReactNode {
  const { push } = useAppNavigation();
  const promote = useMutation(onPromoteToRecipe);

  if (note.recipeId) {
    return (
      <AppLink
        href={`/recipes/${note.recipeId}`}
        className={buttonVariants({ variant: "outline" })}
      >
        <CookingPot aria-hidden="true" />
        View recipe
      </AppLink>
    );
  }

  if (!onPromoteToRecipe) return null;

  async function handlePromote() {
    const result = await promote.run(note.id);
    if (result.success && result.data) push(`/recipes/${result.data.recipeId}`);
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        onClick={handlePromote}
        disabled={promote.isPending}
      >
        <CookingPot aria-hidden="true" />
        {promote.isPending ? "Saving..." : "Save as recipe"}
      </Button>
      <InlineError message={promote.error} />
    </div>
  );
}

function SourcesCard({
  note,
  onRecheckUrl,
}: {
  note: NoteDetail;
  onRecheckUrl?: RecheckUrl;
}): ReactNode {
  if (note.sources.length === 0 && !note.evernote?.source) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{note.sources.length > 1 ? "Sources" : "Source"}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <SourceList
          sources={note.sources}
          fallbackSource={note.evernote?.source}
          onRecheckUrl={onRecheckUrl}
        />
      </CardContent>
    </Card>
  );
}

function TaxonomyCard({
  title,
  items,
}: {
  title: string;
  items: { id: string; name: string }[];
}): ReactNode {
  if (items.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-wrap gap-2">
          {items.map((item) => (
            <li key={item.id}>
              <Badge variant="secondary">{item.name}</Badge>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** A heading inside an ingredient or instruction list, filed by structure review ("For the sauce:"). */
export function SectionHeadingItem({
  text,
  className,
}: {
  text: string;
  className?: string;
}): ReactNode {
  return (
    <li className={cn("pt-1", className)}>
      <h3 className="text-sm font-semibold text-greyscale-800">{text}</h3>
    </li>
  );
}

import { NotFoundState } from "~/components/route-states";
import {
  EnsureGrammarReviewForLineDocument,
  MarkNoteComponentDocument,
  NoteDetailDocument,
  PromoteNoteToRecipeDocument,
  ReparseNoteDocument,
  UnmarkNoteComponentDocument,
  UpdateNoteContentDocument,
} from "~/graphql/generated";
import { useMutationAction } from "~/lib/apollo/cache-coordinator-provider";
import { useCategoryActions, useRecheckUrl } from "~/lib/import-integrity";
import { useIngredientAnnotatorActions } from "~/lib/ingredients";
import { canCurateKnowledge } from "~/lib/permissions";
import { optionalText } from "~/lib/search";
import { useTeachActions } from "~/lib/teach";

import { useCallback } from "react";

import { useReadQuery } from "@apollo/client/react";
import { NoteDetailPageContent } from "@peas/features";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/_authed/notes/$id")({
  validateSearch: z.object({ compose: optionalText }),
  loader: ({ context: { preloadQuery }, params }) => ({
    queryRef: preloadQuery(NoteDetailDocument, {
      variables: { id: params.id },
    }),
  }),
  head: () => ({ meta: [{ title: "Note · Peas" }] }),
  component: NoteDetailPage,
});

function NoteDetailPage() {
  const { queryRef } = Route.useLoaderData();
  const { data } = useReadQuery(queryRef);
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { viewer } = Route.useRouteContext();
  const canCurate = canCurateKnowledge(viewer);
  const categoryActions = useCategoryActions(data.note?.id ?? "");
  const onRecheckUrl = useRecheckUrl();
  const { onApplyDecision, onSearchConcepts } = useTeachActions();
  const { onSearchIngredients } = useIngredientAnnotatorActions();

  const onComposeConsumed = useCallback(() => {
    void navigate({
      search: (previous) => ({ ...previous, compose: undefined }),
      replace: true,
    });
  }, [navigate]);

  const onPromoteToRecipe = useMutationAction(PromoteNoteToRecipeDocument, {
    variables: (noteId: string) => ({ noteId }),
    payload: (result) => result.promoteNoteToRecipe,
    result: (result) => ({
      recipeId: result.promoteNoteToRecipe.recipeId ?? "",
    }),
  });

  const onUpdateNoteContent = useMutationAction(UpdateNoteContentDocument, {
    variables: (noteId: string, content: string) => ({ noteId, content }),
    payload: (result) => result.updateNoteContent,
    result: (result) => ({
      message: result.updateNoteContent.message ?? null,
      parserVersion: result.updateNoteContent.parserVersion ?? null,
      lineCount: result.updateNoteContent.lineCount ?? null,
    }),
  });

  const onReparseNote = useMutationAction(ReparseNoteDocument, {
    variables: (noteId: string) => ({ noteId }),
    payload: (result) => result.reparseNote,
    result: (result) => ({
      message: result.reparseNote.message ?? null,
      parserVersion: result.reparseNote.parserVersion ?? null,
      lineCount: result.reparseNote.lineCount ?? null,
    }),
  });

  const onEnsureGrammarReview = useMutationAction(
    EnsureGrammarReviewForLineDocument,
    {
      variables: (lineId: string) => ({ lineId }),
      payload: (result) => result.ensureGrammarReviewForLine,
      result: (result) => ({
        discoveryId: result.ensureGrammarReviewForLine.discoveryId ?? null,
      }),
    }
  );

  const onMarkNoteComponent = useMutationAction(MarkNoteComponentDocument, {
    variables: (input: {
      noteId: string;
      blockIndex: number;
      conceptId?: string | null;
      name?: string | null;
      linkRecipe?: boolean;
    }) => ({ input }),
    payload: (result) => result.markNoteComponent,
    result: (result) => {
      const component = result.markNoteComponent.component;
      return component
        ? {
            conceptId: component.conceptId,
            conceptName: component.conceptName,
          }
        : null;
    },
  });

  const onUnmarkNoteComponent = useMutationAction(UnmarkNoteComponentDocument, {
    variables: (id: string) => ({ id }),
    payload: (result) => result.unmarkNoteComponent,
    result: (result) => ({
      noteId: result.unmarkNoteComponent.noteId ?? null,
    }),
  });

  if (!data.note) return <NotFoundState />;
  return (
    <NoteDetailPageContent
      note={data.note}
      onPromoteToRecipe={onPromoteToRecipe}
      onRecheckUrl={onRecheckUrl}
      {...categoryActions}
      onUpdateNoteContent={canCurate ? onUpdateNoteContent : undefined}
      onReparseNote={canCurate ? onReparseNote : undefined}
      onEnsureGrammarReview={canCurate ? onEnsureGrammarReview : undefined}
      onApplyDecision={canCurate ? onApplyDecision : undefined}
      onSearchConcepts={canCurate ? onSearchConcepts : undefined}
      onMarkNoteComponent={canCurate ? onMarkNoteComponent : undefined}
      onUnmarkNoteComponent={canCurate ? onUnmarkNoteComponent : undefined}
      onSearchIngredients={canCurate ? onSearchIngredients : undefined}
      composeName={search.compose ?? null}
      onComposeConsumed={onComposeConsumed}
    />
  );
}

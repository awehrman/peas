import {
  NotesPageDocument,
  type NoteSortField as GraphqlNoteSortField,
  type SortDirection as GraphqlSortDirection,
} from "~/graphql/generated";
import { optionalEnum, optionalPage, optionalText } from "~/lib/search";

import { useReadQuery } from "@apollo/client/react";
import {
  NOTE_SORT_DIRECTIONS,
  NOTE_SORT_FIELDS,
  NOTE_STATUS_OPTIONS,
  NotesListPageContent,
  type NoteSortDirection,
  type NoteSortField,
} from "@peas/features";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const searchSchema = z.object({
  status: optionalEnum(NOTE_STATUS_OPTIONS),
  q: optionalText,
  page: optionalPage,
  sort: optionalEnum(NOTE_SORT_FIELDS),
  dir: optionalEnum(NOTE_SORT_DIRECTIONS),
});

export const Route = createFileRoute("/_authed/notes/")({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ context: { preloadQuery }, deps }) => ({
    queryRef: preloadQuery(NotesPageDocument, {
      variables: {
        status: deps.status ?? null,
        query: deps.q ?? null,
        page: deps.page ?? 1,
        sort: toGraphqlSort(deps.sort),
        direction: toGraphqlDirection(deps.dir),
      },
    }),
  }),
  head: () => ({ meta: [{ title: "Notes · Peas" }] }),
  component: NotesPage,
});

function toGraphqlSort(
  sort: NoteSortField | undefined
): GraphqlNoteSortField | null {
  if (!sort) return null;
  return sort.toUpperCase() as GraphqlNoteSortField;
}

function toGraphqlDirection(
  direction: NoteSortDirection | undefined
): GraphqlSortDirection | null {
  if (!direction) return null;
  return direction.toUpperCase() as GraphqlSortDirection;
}

function NotesPage() {
  const { queryRef } = Route.useLoaderData();
  const { data } = useReadQuery(queryRef);
  const search = Route.useSearch();
  return (
    <NotesListPageContent
      data={data.notes}
      filters={{
        status: search.status,
        query: search.q,
        sort: search.sort,
        direction: search.dir,
      }}
    />
  );
}

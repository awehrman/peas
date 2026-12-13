import { NotFoundState } from "~/components/route-states";
import {
  DiscoveryExamplesDocument,
  type DiscoveryReviewQuery,
  DiscoveryReviewDocument,
} from "~/graphql/generated";
import { useIngredientAnnotatorActions } from "~/lib/ingredients";
import { optionalText } from "~/lib/search";
import { queueNeighbors, useTeachActions } from "~/lib/teach";

import {
  type ComponentProps,
  type RefObject,
  Suspense,
  useCallback,
  useEffect,
  useRef,
} from "react";

import type { QueryRef } from "@apollo/client/react";
import { useApolloClient, useReadQuery } from "@apollo/client/react";
import { Spinner } from "@peas/components";
import {
  type DiscoveryExample,
  DiscoveryReviewPageContent,
} from "@peas/features";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/_authed/teach/$discoveryId")({
  validateSearch: z.object({ taught: optionalText }),
  loader: ({ context: { preloadQuery }, params }) => ({
    queryRef: preloadQuery(DiscoveryReviewDocument, {
      variables: { id: params.discoveryId },
    }),
  }),
  head: () => ({ meta: [{ title: "Review · Teach Peas · Peas" }] }),
  component: DiscoveryReviewPage,
});

type DiscoveryReviewPageProps = ComponentProps<typeof DiscoveryReviewPageContent>;
type RememberPage = (props: DiscoveryReviewPageProps) => void;

function DiscoveryReviewPage() {
  const { queryRef } = Route.useLoaderData();
  const lastPage = useRef<DiscoveryReviewPageProps | null>(null);
  const remember = useCallback<RememberPage>((props) => {
    lastPage.current = props;
  }, []);

  return (
    <Suspense fallback={<PreviousDiscoveryPage lastPage={lastPage} />}>
      <DiscoveryReviewView queryRef={queryRef} onRender={remember} />
    </Suspense>
  );
}

/**
 * Suspense-read queries suspend again on refetch. Creating/saving an ingredient from Full add would otherwise swap the whole Teach card for the layout spinner and remount the annotator empty. Keep the last page on screen, dimmed and inert, until fresh data arrives.
 */
function PreviousDiscoveryPage({
  lastPage,
}: {
  lastPage: RefObject<DiscoveryReviewPageProps | null>;
}) {
  const props = lastPage.current;
  if (!props)
    return (
      <div
        role="status"
        aria-label="Loading"
        className="flex h-full items-center justify-center"
      >
        <Spinner />
      </div>
    );
  return (
    <div inert aria-busy="true" className="opacity-70 transition-opacity">
      <DiscoveryReviewPageContent {...props} />
    </div>
  );
}

function DiscoveryReviewView({
  queryRef,
  onRender,
}: {
  queryRef: QueryRef<DiscoveryReviewQuery>;
  onRender: RememberPage;
}) {
  const { data } = useReadQuery(queryRef);
  const search = Route.useSearch();
  const client = useApolloClient();
  const {
    onApplyDecision,
    onDefer,
    onMarkNoise,
    onPreviewDecision,
    onSearchConcepts,
  } = useTeachActions();
  const ingredientCuration = useIngredientAnnotatorActions();
  const discoveryId = data.discovery?.id ?? "";

  const onLoadExamples = useCallback(
    async (offset: number, limit: number): Promise<DiscoveryExample[]> => {
      const { data: found } = await client.query({
        query: DiscoveryExamplesDocument,
        variables: { id: discoveryId, offset, limit },
        fetchPolicy: "network-only",
      });
      return found?.discovery?.examples ?? [];
    },
    [client, discoveryId]
  );

  if (!data.discovery) return <NotFoundState />;
  const { previousId, nextId } = queueNeighbors(
    data.discoveryQueue.items.map((item) => item.id),
    data.discovery.id
  );

  const props: DiscoveryReviewPageProps = {
    discovery: data.discovery,
    examples: data.discovery.examples,
    vocabulary: data.vocabulary,
    previousId,
    nextId,
    taughtMessage: search.taught ?? null,
    onApplyDecision,
    onDefer,
    onMarkNoise,
    onPreviewDecision,
    onSearchConcepts,
    onLoadExamples,
    ingredientCuration,
  };
  useEffect(() => onRender(props));

  return <DiscoveryReviewPageContent key={data.discovery.id} {...props} />;
}

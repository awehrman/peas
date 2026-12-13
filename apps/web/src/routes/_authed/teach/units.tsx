import {
  MeasureUnitsDocument,
  RetireUnitDocument,
  UpsertUnitDocument,
} from "~/graphql/generated";
import { useMutationAction } from "~/lib/apollo/cache-coordinator-provider";
import { optionalFlag } from "~/lib/search";

import { useReadQuery } from "@apollo/client/react";
import {
  UnitsGuidePageContent,
  type UpsertUnitInput,
} from "@peas/features";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const searchSchema = z.object({
  retired: optionalFlag,
});

export const Route = createFileRoute("/_authed/teach/units")({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ context: { preloadQuery }, deps }) => ({
    queryRef: preloadQuery(MeasureUnitsDocument, {
      variables: { includeDeprecated: deps.retired ?? false },
    }),
  }),
  head: () => ({ meta: [{ title: "Units · Teach Peas · Peas" }] }),
  component: UnitsPage,
});

function UnitsPage() {
  const { queryRef } = Route.useLoaderData();
  const { data } = useReadQuery(queryRef);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  const onUpsertUnit = useMutationAction(UpsertUnitDocument, {
    variables: (input: UpsertUnitInput) => ({ input }),
    payload: (result) => result.upsertUnit,
  });
  const onRetireUnit = useMutationAction(RetireUnitDocument, {
    variables: (id: string) => ({ id }),
    payload: (result) => result.retireUnit,
  });

  return (
    <UnitsGuidePageContent
      units={data.measureUnits}
      includeDeprecated={search.retired ?? false}
      onIncludeDeprecatedChange={(include) => {
        void navigate({
          search: (prev) => ({
            ...prev,
            retired: include ? true : undefined,
          }),
        });
      }}
      canEdit
      onUpsertUnit={onUpsertUnit}
      onRetireUnit={onRetireUnit}
    />
  );
}

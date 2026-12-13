import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old /lexicon/$entryId URLs redirect under Teach. */
export const Route = createFileRoute("/_authed/lexicon/$entryId")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/teach/lexicon/$entryId",
      params: { entryId: params.entryId },
    });
  },
});

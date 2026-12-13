import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old /lexicon/unknown URLs redirect under Teach, keeping search params. */
export const Route = createFileRoute("/_authed/lexicon/unknown")({
  beforeLoad: ({ location }) => {
    throw redirect({
      href: `/teach/lexicon/unknown${location.searchStr}`,
    });
  },
});

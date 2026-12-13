import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old /lexicon URLs redirect under Teach, keeping search params. */
export const Route = createFileRoute("/_authed/lexicon/")({
  beforeLoad: ({ location }) => {
    throw redirect({
      href: `/teach/lexicon${location.searchStr}`,
    });
  },
});

import { Outlet, createFileRoute } from "@tanstack/react-router";

/** Layout for legacy /lexicon redirects; children send traffic to /teach/lexicon. */
export const Route = createFileRoute("/_authed/lexicon")({
  component: Outlet,
});

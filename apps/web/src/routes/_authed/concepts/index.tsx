import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/concepts/")({
  beforeLoad: () => {
    throw redirect({ to: "/ingredients", search: { view: "unreviewed" } });
  },
});

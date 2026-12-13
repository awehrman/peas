import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/concepts/$id")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/ingredients",
      search: { id: params.id },
    });
  },
});

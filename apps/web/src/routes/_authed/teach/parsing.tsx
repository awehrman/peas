import { ParsingGuidePageContent } from "@peas/features";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/teach/parsing")({
  head: () => ({ meta: [{ title: "How parsing works · Teach Peas · Peas" }] }),
  component: ParsingGuidePageContent,
});

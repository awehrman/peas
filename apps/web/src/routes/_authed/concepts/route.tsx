import { Outlet, createFileRoute } from "@tanstack/react-router";

/**
 * Legacy Concepts catalog routes redirect to Ingredients (same FoodConcept ids).
 * GraphQL Concept resolvers remain for Teach.
 */
export const Route = createFileRoute("/_authed/concepts")({
  component: ConceptsRedirectLayout,
});

function ConceptsRedirectLayout() {
  return <Outlet />;
}

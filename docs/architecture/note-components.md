# Spec: Note components (composed blocks)

## Objective

Curators can mark an ingredient block on a note as the definition of a composed food (e.g. Cumberland sauce under “For the Cumberland sauce:”). That food appears on Ingredients as composed. Searches and the ingredient card link back to notes/recipes that define it. A composed food may optionally point at a whole recipe via `composedRecipeId`; it does not require one.

## Success criteria

- Marking a block creates or links a `FoodConcept` with `isComposed: true` and a `NoteComponent` for `(noteId, blockIndex)`.
- The note UI shows the composed label on that block and can remove it.
- The ingredient card lists **Defined in** note/recipe links from `NoteComponent`.
- Optional **Link this note’s recipe**: sets `composedRecipeId` when the note has a recipe.
- One block maps to at most one component; the same concept may be defined on many notes.

## Span rules

- Span = `ParsedIngredientLine.blockIndex` (blank-line ingredient group).
- Optional `headingLineId` = first `SECTION_HEADING` line in that block, when present.
- Suggested name = heading text with leading “For the ” / “For ” and trailing `:` stripped; otherwise empty (curator types a name).

## Boundaries

- Always: cascade delete with the note; set `isComposed` when marking.
- Ask first: promoting a block into its own child `Recipe` row.
- Never: auto-create a child recipe per sauce section in this phase.

-- Proposed ingredients resolve immediately: FOOD lexicon names become ACTIVE even while the concept stays PROPOSED.
-- Approve only verifies the concept; leftover PROPOSED FOOD rows from before this change are activated here.

UPDATE "LexiconEntry" AS entry
SET status = 'ACTIVE'
FROM "FoodConcept" AS concept
WHERE entry."conceptId" = concept.id
  AND entry.role = 'FOOD'
  AND entry.status = 'PROPOSED'
  AND concept.status <> 'DEPRECATED';

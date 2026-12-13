-- Compositional part/product lexicon role (zest, juice, thigh, leaves, …).

ALTER TYPE "LexiconRole" ADD VALUE IF NOT EXISTS 'FOOD_PART';

ALTER TABLE "LexiconEntry" DROP CONSTRAINT IF EXISTS "LexiconEntry_role_target_check";
ALTER TABLE "LexiconEntry" ADD CONSTRAINT "LexiconEntry_role_target_check" CHECK (
  (role = 'FOOD' AND "conceptId" IS NOT NULL AND "attributeValueId" IS NULL AND "preparationId" IS NULL AND "valueKey" IS NULL)
  OR (role = 'ATTRIBUTE' AND "attributeValueId" IS NOT NULL AND "conceptId" IS NULL AND "preparationId" IS NULL AND "valueKey" IS NULL)
  OR (role = 'PREPARATION' AND "preparationId" IS NOT NULL AND "conceptId" IS NULL AND "attributeValueId" IS NULL AND "valueKey" IS NULL)
  OR (role IN ('DEGREE', 'MEASUREMENT_MODIFIER', 'INSTRUCTION', 'COMMENT', 'FOOD_PART') AND "valueKey" IS NOT NULL AND "conceptId" IS NULL AND "attributeValueId" IS NULL AND "preparationId" IS NULL)
);

-- Retire a lexicon entry by id (from note annotator or lexicon list).

ALTER TYPE "DecisionType" ADD VALUE IF NOT EXISTS 'RETIRE_ENTRY';

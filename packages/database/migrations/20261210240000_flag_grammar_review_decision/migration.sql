-- Decision type for flagging a whole ingredient line for grammar review.

ALTER TYPE "DecisionType" ADD VALUE IF NOT EXISTS 'FLAG_GRAMMAR_REVIEW';

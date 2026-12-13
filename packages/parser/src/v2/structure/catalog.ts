import {
  FINDING_MARGIN,
  SETTLED_LEAD,
} from "./validate.js";
import {
  MIN_KIND_SCORE,
  SIGNAL_WEIGHTS,
} from "./score.js";
import {
  MIN_INSTRUCTION_LENGTH,
  MIN_LINE_LENGTH,
} from "./segment-content.js";
import {
  type ScoredBlockKind,
  SCORED_BLOCK_KINDS,
  type SignalId,
  SIGNAL_IDS,
} from "./types.js";
import { STRUCTURE_CLASSIFIER_VERSION } from "./version.js";

/**
 * Curator-facing explanation of when each signal fires. Kept next to SIGNAL_WEIGHTS so the teach UI stays tied to the classifier.
 */
export const SIGNAL_DESCRIPTIONS: Record<SignalId, string> = {
  IMPORTER_SECTION:
    "Where the blank-line importer already filed the line (ingredient or instruction). Soft evidence that can be overturned.",
  LEADING_QUANTITY:
    "The line opens with an amount the ingredient grammar recognizes (2, 1/2, 1–2, a can, …).",
  UNIT: "A leading quantity includes a known unit (cup, tbsp, clove, …).",
  UNSPECIFIED_AMOUNT:
    "An amount without a number, such as “to taste”, “a few sprigs”, or “as needed”.",
  INGREDIENT_NOTE:
    "A trailing usage note common on ingredient lines (to taste, divided, for garnish, optional, …).",
  KNOWN_FOOD:
    "The food lexicon matched at least one food on a line that does not open like a step.",
  SHORT_PHRASE:
    "A short phrase (≤8 words, one sentence, no period) that does not look like a heading.",
  VERB_NOT_INGREDIENT:
    "Against ingredient: the line opens with a cooking verb, so a quantity alone should not win.",
  COOKING_VERB:
    "Opens with a cooking verb in base form (preheat, whisk, bake, …), not a participle like “roasted”.",
  STEP_OPENER:
    "Opens with a step phrase such as “In a”, “Meanwhile”, “Once”, or “To make”.",
  NUMBERED_STEP: "Starts with a step number or “Step N”.",
  TEMPERATURE:
    "Mentions an oven or stove temperature (400°, medium heat, …).",
  DURATION: "Mentions a cooking duration (20 minutes, overnight, …).",
  UNTIL: "Contains “until” (until golden, until thickened, …).",
  SEVERAL_SENTENCES: "Two or more sentences on the same line.",
  SENTENCE: "Ends with a period and has at least six words.",
  LONG: "More than 20 words.",
  QUANTITY_NOT_STEP:
    "Against instruction: a leading quantity alone should not make a line a step (“Cook for 20 minutes” still needs verb evidence).",
  COLON_HEADING:
    "Short line with no quantity that ends in a colon (“For the sauce:”).",
  FOR_THE: "Whole line matches “For the …” (optional trailing colon).",
  HEADING_WORD:
    "The whole line is a section label such as Garnish, To serve, Sauce, or Ingredients.",
  ALL_CAPS: "Short all-caps line with no quantity.",
  SENTENCE_NOT_HEADING:
    "Against heading: ends with a period and has at least four words.",
  NOTE_MARKER:
    "Opens like a note or tip (“Note:”, “Tip:”, “Make-ahead”, “Storage”, …).",
  PARENTHESIZED: "The whole line is wrapped in parentheses.",
  YIELD:
    "Looks like yield, servings, timing, or source credit (“Serves 4”, “Prep time: …”, “Adapted from …”).",
  URL: "The whole line is a URL.",
  FOLLOWED_BY_INGREDIENTS:
    "Neighbor context: a short heading-shaped line that opens an ingredient block ahead of a clear ingredient.",
  BETWEEN_INGREDIENTS:
    "Neighbor context: a short heading-shaped line between two clear ingredients.",
  NEXT_TO_INSTRUCTIONS:
    "Neighbor context: an uncertain or step-like line next to a clear instruction.",
};

export interface StructureSignalCatalogEntry {
  id: SignalId;
  kind: ScoredBlockKind;
  weight: number;
  description: string;
}

export interface StructureSignalCatalogGroup {
  kind: ScoredBlockKind;
  signals: StructureSignalCatalogEntry[];
}

/**
 * How the blank-line importer files lines before the classifier runs. Constants come from segmentContent.
 */
export interface StructureImporterRule {
  summary: string;
  minLineLength: number;
  minInstructionLength: number;
}

/**
 * The structure classifier rules as the teach UI should show them: version, thresholds, importer rule, and every signal with its weight and description.
 *
 * @example
 * structureSignalCatalog().version // "1.0.0"
 * structureSignalCatalog().groups[0].kind // "INGREDIENT"
 */
export function structureSignalCatalog(): {
  version: string;
  minKindScore: number;
  findingMargin: number;
  settledLead: number;
  importer: StructureImporterRule;
  groups: StructureSignalCatalogGroup[];
  byId: Record<SignalId, StructureSignalCatalogEntry>;
} {
  const byId = Object.fromEntries(
    SIGNAL_IDS.map((id) => {
      const { kind, weight } = SIGNAL_WEIGHTS[id];
      const entry: StructureSignalCatalogEntry = {
        id,
        kind,
        weight,
        description: SIGNAL_DESCRIPTIONS[id],
      };
      return [id, entry];
    })
  ) as Record<SignalId, StructureSignalCatalogEntry>;

  const groups = SCORED_BLOCK_KINDS.map((kind) => ({
    kind,
    signals: SIGNAL_IDS.map((id) => byId[id])
      .filter((entry) => entry.kind === kind)
      .sort(
        (a, b) =>
          Math.abs(b.weight) - Math.abs(a.weight) || a.id.localeCompare(b.id)
      ),
  }));

  return {
    version: STRUCTURE_CLASSIFIER_VERSION,
    minKindScore: MIN_KIND_SCORE,
    findingMargin: FINDING_MARGIN,
    settledLead: SETTLED_LEAD,
    importer: {
      summary:
        "A line is an instruction only when it sits alone between blank lines (or short junk under the minimum length), is at least the instruction minimum long, and is not the first real content line. Everything else joins an ingredient block. Shorter lines are dropped and do not block isolation.",
      minLineLength: MIN_LINE_LENGTH,
      minInstructionLength: MIN_INSTRUCTION_LENGTH,
    },
    groups,
    byId,
  };
}

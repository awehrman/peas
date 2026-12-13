import type { CategoryMembership, NoteSourceLink } from "../import-integrity/types";
import type { NoteMention } from "../teach/mention-panel";

export const NOTE_STATUS_OPTIONS = [
  "PENDING",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
  "DUPLICATE",
] as const;

export type NoteStatus = (typeof NOTE_STATUS_OPTIONS)[number];

export type LineReviewStatus = "UNREVIEWED" | "CORRECT" | "INCORRECT";

export type IngredientLineParseStatus =
  | "AWAITING_PARSING"
  | "COMPLETED_WITH_ERROR"
  | "COMPLETED_SUCCESSFULLY";

export interface NoteListItem {
  id: string;
  title: string | null;
  status: NoteStatus;
  duplicateConfidence: number | null;
  /** Active ingredient lines with leftover unknown text (unresolved mention or non-empty unresolved spans). */
  parsedUnknownCount: number;
  ingredientLineCount: number;
  instructionLineCount: number;
  thumbnailUrl: string | null;
  notebook: string | null;
  recipeId: string | null;
  archivedAt: string | null;
  createdAt: string;
}

export interface NotesPageData {
  items: NoteListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export const NOTE_SORT_FIELDS = [
  "title",
  "status",
  "ingredients",
  "instructions",
  "unknowns",
  "notebook",
  "imported",
] as const;

export type NoteSortField = (typeof NOTE_SORT_FIELDS)[number];

export const NOTE_SORT_DIRECTIONS = ["asc", "desc"] as const;

export type NoteSortDirection = (typeof NOTE_SORT_DIRECTIONS)[number];

export interface NotesFilters {
  status?: NoteStatus;
  query?: string;
  sort?: NoteSortField;
  direction?: NoteSortDirection;
}

export interface NoteIngredientLine {
  id: string;
  blockIndex: number;
  lineIndex: number;
  reference: string;
  parseStatus: IngredientLineParseStatus;
  reviewStatus: LineReviewStatus;
  isActive: boolean;
  parserVersion: string | null;
  /** SECTION_HEADING for a heading filed by structure review; other kinds mark a line moved or set aside. */
  lineKind?: string;
  /** v2 mentions, one per segment part; empty until the line is parsed. */
  mentions: NoteMention[];
}

export interface NoteDetail {
  id: string;
  title: string | null;
  status: NoteStatus;
  createdAt: string;
  errorMessage: string | null;
  duplicateConfidence: number | null;
  parsingErrorCount: number;
  evernote: {
    source: string | null;
    notebook: string | null;
    tags: string[];
    originalCreatedAt: string | null;
  } | null;
  images: {
    id: string;
    url: string;
    thumbnailUrl: string | null;
    processingStatus: string;
  }[];
  archivedAt: string | null;
  archivedReason: string | null;
  supersededById: string | null;
  /** Open duplicate candidates for this note. */
  pendingDuplicateIds: string[];
  /** Primary first. */
  sources: NoteSourceLink[];
  /** Every membership, excluded ones included. */
  categories: CategoryMembership[];
  tags: { id: string; name: string }[];
  ingredientBlocks: { blockIndex: number; lines: NoteIngredientLine[] }[];
  instructions: {
    id: string;
    lineIndex: number;
    text: string;
    isActive: boolean;
    lineKind?: string;
  }[];
  /** Ingredient blocks marked as definitions of composed foods. */
  components: NoteComponent[];
  /** Stored note content: extracted lines joined by newlines. */
  html: string;
  recipeId: string | null;
  /** Running parser version used when reparsing this note. */
  currentParserVersion: string;
}

/** An ingredient block on a note that defines a composed food. */
export interface NoteComponent {
  id: string;
  blockIndex: number;
  headingLineId: string | null;
  headingText: string | null;
  conceptId: string;
  conceptName: string;
}

export * from "./types.js";
export { STRUCTURE_CLASSIFIER_VERSION } from "./version.js";
export {
  BlockSignalSchema,
  SplitPartSchema,
  StructureProposalSchema,
} from "./schemas.js";
export {
  MIN_INSTRUCTION_LENGTH,
  MIN_LINE_LENGTH,
  segmentContent,
  splitStoredContent,
} from "./segment-content.js";
export {
  type BlockFeatureOptions,
  type BlockFeatures,
  blockFeatures,
  leadingHeading,
} from "./features.js";
export { MIN_KIND_SCORE, SIGNAL_WEIGHTS, featureSignals } from "./score.js";
export {
  SIGNAL_DESCRIPTIONS,
  type StructureImporterRule,
  type StructureSignalCatalogEntry,
  type StructureSignalCatalogGroup,
  structureSignalCatalog,
} from "./catalog.js";
export {
  type BlockClassification,
  FINDING_MARGIN,
  SETTLED_LEAD,
  type SplitPart,
  type StructureFinding,
  type StructureProposal,
  type StructureValidation,
  classifyLine,
  proposalLabel,
  validateStructure,
} from "./validate.js";
export {
  type ShadowNoteInput,
  type ShadowNoteResult,
  type ShadowSampleRow,
  type ShadowSummary,
  type StoredDrift,
  type StoredFiling,
  buildShadowReport,
  shadowNote,
  storedDrift,
  summarizeShadow,
} from "./shadow.js";
export {
  type BlockOutcome,
  type LabelMetrics,
  type LabelledContent,
  type StructureEvaluation,
  type StructureFixtureNote,
  buildStructureReport,
  evaluateStructure,
  parseFixtureNote,
} from "./evaluate.js";

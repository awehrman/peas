/**
 * Import feature types based on the architecture document
 */

export interface FileUploadItem {
  id: string;
  file: File;
  status: "pending" | "uploading" | "completed" | "failed";
  progress: number;
  error?: string;
}

export interface UploadBatch {
  importId: string;
  createdAt: string;
  numberOfFiles: number;
  files: FileUploadItem[];
  directoryName?: string;
  successMessage?: string;
  errorMessage?: string;
}

export interface UploadState {
  /** Notes from the current selection that have not started uploading yet */
  pendingBatches: UploadBatch[];
  currentBatch?: UploadBatch;
  previousBatches: UploadBatch[];
}

export interface WsConnectionState {
  lastSuccessfulConnectionAt?: string;
  status: "idle" | "connecting" | "connected" | "error" | "reconnecting";
  reconnectionAttempts: number;
}

// WebSocket message types for better type safety
export interface WebSocketMessage {
  type: "status_update" | "connection_established" | "pong" | "error";
  data: StatusEvent | { message: string } | Record<string, unknown>;
}

export interface StatusEvent {
  importId: string;
  noteId?: string;
  status: string;
  progress?: number;
  message?: string;
  context?: string;
  currentCount?: number;
  totalCount?: number;
  indentLevel?: number;
  metadata?: Record<string, unknown>;
}

export interface ImportStatsState {
  numberOfIngredients: number;
  numberOfNotes: number;
  numberOfParsingErrors: number;
}

export interface StepStatus {
  started: boolean;
  completed: boolean;
  hasError: boolean;
  startMessage?: string;
  completedMessage?: string;
  errorMessage?: string;
  progressMessage?: string;
  steps?: number;
  processedSteps?: number;
  erroredSteps?: number;
}

export interface ImportCard {
  id: string;
  noteId?: string;
  title?: string;
  thumbnailUrl?: string;
  /** Website URL or book reference the recipe came from */
  source?: string;
  /** Set by the queue's final note_completion event */
  isComplete: boolean;
  /** Active ingredient lines with leftover unknown text; set on note_completion. */
  parsedUnknownCount?: number;
  ingredientLineCount?: number;
  instructionLineCount?: number;
  status: {
    uploaded: StepStatus;
    cleanedNote: StepStatus;
    savedNote: StepStatus;
    ingredientProcessing: StepStatus;
    instructionProcessing: StepStatus;
    connectingSource: StepStatus;
    addingImages: StepStatus;
    addingTags: StepStatus;
    addingCategories: StepStatus;
    checkDuplicates: StepStatus;
  };
}

export type ImportCardDetails = Partial<
  Pick<
    ImportCard,
    | "title"
    | "thumbnailUrl"
    | "source"
    | "isComplete"
    | "parsedUnknownCount"
    | "ingredientLineCount"
    | "instructionLineCount"
  >
>;

export interface ActivityState {
  /** Card ids in the order their first event arrived */
  cardIds: string[];
  cardsById: Record<string, ImportCard>;
}

export interface ImportState {
  uploads: UploadState;
  wsConnection: WsConnectionState;
  stats: ImportStatsState;
  activity: ActivityState;
}

// Action types
export type UploadAction =
  | { type: "QUEUE_BATCHES"; batches: UploadBatch[] }
  | {
      type: "START_BATCH";
      importId: string;
      createdAt: string;
      numberOfFiles: number;
    }
  | { type: "ADD_FILES"; files: FileUploadItem[]; directoryName?: string }
  | {
      type: "UPDATE_FILE_STATUS";
      fileId: string;
      status: FileUploadItem["status"];
      progress?: number;
      error?: string;
    }
  | { type: "REMOVE_FILE"; fileId: string }
  | { type: "CLEAR_FILES" }
  | {
      type: "UPDATE_BATCH_STATUS";
      importId: string;
      status: FileUploadItem["status"];
      progress?: number;
      error?: string;
    }
  | { type: "COMPLETE_BATCH"; successMessage: string }
  | { type: "FAIL_BATCH"; errorMessage: string }
  | { type: "RESET_CURRENT_BATCH" }
  | { type: "CLEAR_ALL_BATCHES" };

export type WsAction =
  | { type: "WS_CONNECTING" }
  | { type: "WS_CONNECTED"; timestamp: string }
  | { type: "WS_DISCONNECTED" }
  | { type: "WS_RETRY" }
  | { type: "WS_ERROR" };

export type StatsAction = { type: "REFRESH_STATS"; stats: ImportStatsState };

export type ActivityAction =
  | { type: "ADD_IMPORT_CARD"; card: ImportCard }
  | {
      type: "UPDATE_CARD_STATUS";
      cardId: string;
      step: keyof ImportCard["status"];
      statusUpdate: Partial<StepStatus>;
      noteId?: string;
    }
  | { type: "UPDATE_CARD_DETAILS"; cardId: string; details: ImportCardDetails }
  | { type: "RESET_ACTIVITY" };

export type ImportAction =
  | UploadAction
  | WsAction
  | StatsAction
  | ActivityAction;

// Context value types for proper TypeScript export
export interface UploadContextValue {
  state: UploadState;
  dispatch: (action: UploadAction) => void;
}

export interface WsContextValue {
  state: WsConnectionState;
  dispatch: (action: WsAction) => void;
  connect: () => void;
  disconnect: () => void;
  sendMessage: <T extends WebSocketMessage>(message: T) => void;
}

export interface StatsContextValue {
  state: ImportStatsState;
  dispatch: (action: StatsAction) => void;
}

export interface ActivityContextValue {
  state: ActivityState;
  dispatch: (action: ActivityAction) => void;
}

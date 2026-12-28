import type { OutputFile, ProgressReport } from "@/types/processor";

export type RunStatus =
  | "idle"
  | "ready"
  | "running"
  | "done"
  | "error"
  | "cancelled";

/** File metadata kept in React state. The File objects themselves stay in a ref. */
export type SelectedFile = {
  id: string;
  name: string;
  size: number;
  type: string;
};

export type RunError = {
  /** Translation key under `errors.*`. */
  messageKey: string;
  values?: Record<string, string | number>;
};

/** One item of a batch that threw, kept alongside the outputs that succeeded. */
export type RunFailure = {
  /** The input file's name, so the user knows which one to re-check. */
  label: string;
  error: RunError;
};

/**
 * How a finished run went. Present only in the `done` state.
 *
 * Needed because "done" is no longer binary: a 20-file batch can finish with 18
 * outputs, 2 failures and a cancellation, and the UI has to say so.
 */
export type RunSummary = {
  completed: number;
  total: number;
  /** Cancelled partway; `outputs` holds the items that had already finished. */
  aborted: boolean;
};

export type RunState = {
  status: RunStatus;
  files: SelectedFile[];
  options: Record<string, unknown>;
  progress: ProgressReport;
  outputs: OutputFile[];
  warnings: string[];
  failures: RunFailure[];
  summary: RunSummary | null;
  error: RunError | null;
};

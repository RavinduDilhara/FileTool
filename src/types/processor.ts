/**
 * The uniform contract every file operation implements.
 *
 * Nothing outside `lib/processors/**` knows what a PDF or a spreadsheet is.
 * The UI, the Web Worker runner, batch mode, progress and cancellation are all
 * written once against this interface.
 */

/** A single produced artifact, ready to be previewed or downloaded. */
export type OutputFile = {
  name: string;
  mime: string;
  /** Raw bytes. Transferable across the worker boundary. */
  data: Uint8Array;
};

export type ProcessorResult = {
  files: OutputFile[];
  /** Non-fatal notes to surface to the user (fidelity caveats, skipped pages…). */
  warnings?: string[];
};

/** Reported to the UI from inside the processor (and across the worker boundary). */
export type ProgressReport = {
  /** 0..1, or `null` when the work is genuinely indeterminate. */
  fraction: number | null;
  /** Translation key for the current step, e.g. "progress.readingFile". */
  stepKey?: string;
  /** Interpolation values for `stepKey`. */
  stepValues?: Record<string, string | number>;
};

export type ProcessorContext = {
  onProgress: (report: ProgressReport) => void;
  /**
   * Aborted when the user cancels. Processors MUST check it between units of
   * work and throw `AbortError` promptly — see `throwIfAborted`.
   */
  signal: AbortSignal;
};

export type ProcessorInput<TOptions> = {
  files: File[];
  options: TOptions;
};

/**
 * Where the work runs.
 * - `worker`: default. CPU-heavy, DOM-free (OffscreenCanvas is available).
 * - `main`: only for processors that genuinely need the document (docx-preview,
 *   html-to-image). Blocks the UI thread, so justify it in a comment.
 */
export type ProcessorRuntime = "worker" | "main";

export type Processor<TOptions = Record<string, never>> = {
  id: string;
  runtime: ProcessorRuntime;
  /** Hard input guard, enforced before `run` is ever called. */
  limits: {
    maxFiles: number;
    maxTotalBytes: number;
  };
  run(
    input: ProcessorInput<TOptions>,
    ctx: ProcessorContext,
  ): Promise<ProcessorResult>;
};

/** Thrown by `throwIfAborted`; recognised by the run state machine as a cancel. */
export class AbortError extends Error {
  constructor() {
    super("Operation cancelled");
    this.name = "AbortError";
  }
}

export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new AbortError();
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/** Helper so processors don't repeat the generic plumbing. */
export function defineProcessor<TOptions>(
  processor: Processor<TOptions>,
): Processor<TOptions> {
  return processor;
}

import * as Comlink from "comlink";
import type { RunnerApi } from "@/lib/worker/runner.worker";
import {
  loadProcessor,
  processorRuntimes,
  type ProcessorId,
} from "@/lib/processors/registry";
import {
  AbortError,
  isAbortError,
  type ProcessorResult,
  type ProgressReport,
} from "@/types/processor";

type WorkerHandle = {
  worker: Worker;
  api: Comlink.Remote<RunnerApi>;
};

let handle: WorkerHandle | null = null;

function getWorker(): WorkerHandle {
  if (handle) return handle;
  const worker = new Worker(
    new URL("./runner.worker.ts", import.meta.url),
    { type: "module" },
  );
  handle = { worker, api: Comlink.wrap<RunnerApi>(worker) };
  return handle;
}

/** Hard reset. Used when a cancel doesn't land, and to free memory after a job. */
export function disposeWorker(): void {
  handle?.worker.terminate();
  handle = null;
}

export type RunRequest = {
  processorId: ProcessorId;
  files: File[];
  options: unknown;
  onProgress: (report: ProgressReport) => void;
  signal: AbortSignal;
};

/**
 * Single dispatch point for the UI. Chooses worker vs. main thread from the
 * statically-declared runtime, so the heavy module is never imported just to
 * decide where to run it.
 */
export async function runProcessor({
  processorId,
  files,
  options,
  onProgress,
  signal,
}: RunRequest): Promise<ProcessorResult> {
  if (signal.aborted) throw new AbortError();

  if (processorRuntimes[processorId] === "main") {
    const processor = await loadProcessor(processorId);
    return processor.run({ files, options: options as never }, {
      onProgress,
      signal,
    });
  }

  const { api } = getWorker();
  let hardKill: ReturnType<typeof setTimeout> | undefined;

  const onAbort = () => {
    void api.cancel();
    // If the processor is stuck in a non-yielding library call, cooperative
    // cancel can't land. Fall back to terminating after a grace period.
    hardKill = setTimeout(disposeWorker, 2000);
  };
  signal.addEventListener("abort", onAbort, { once: true });

  try {
    return await api.run(
      processorId,
      files,
      options,
      Comlink.proxy(onProgress),
    );
  } catch (error) {
    // A terminated worker rejects with a DOMException, not our AbortError.
    if (signal.aborted && !isAbortError(error)) throw new AbortError();
    throw error;
  } finally {
    clearTimeout(hardKill);
    signal.removeEventListener("abort", onAbort);
  }
}

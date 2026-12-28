import { isAbortError, type OutputFile, type ProcessorResult, type ProgressReport } from "@/types/processor";

/**
 * One unit of work: the file set handed to a single processor invocation.
 *
 * For a many-to-one tool (merge PDF) there is exactly one item holding every
 * selected file. For every other tool there is one item PER file, which is what
 * turns a 20-file selection into 20 sequential runs without a single processor
 * knowing that batching exists.
 */
export type BatchItem = {
  id: string;
  /** Shown in progress and failure messages. Usually the input file's name. */
  label: string;
  files: File[];
};

/** Injected so the queue can be unit-tested without a worker or a browser. */
export type BatchRunner = (
  files: File[],
  onProgress: (report: ProgressReport) => void,
) => Promise<ProcessorResult>;

export type BatchFailure = {
  label: string;
  /** Raw thrown message, still in `key:detail` form. The caller translates. */
  message: string;
};

export type BatchResult = {
  outputs: OutputFile[];
  warnings: string[];
  failures: BatchFailure[];
  /** Items that produced output. */
  completed: number;
  total: number;
  /** True when the run was cancelled partway; `outputs` holds what finished. */
  aborted: boolean;
};

/**
 * Split a selection into units of work.
 *
 * `multiple` on a ToolConfig means "the processor takes many files in one run"
 * - either to combine them (merge PDF) or because it already loops internally
 * (the image tools, whose progress messages count "image 3 of 12"). Everything
 * else is a one-file processor, so each file becomes its own item.
 */
export function planBatch(
  files: readonly File[],
  acceptsManyFiles: boolean,
): BatchItem[] {
  if (files.length === 0) return [];

  if (acceptsManyFiles) {
    const first = files[0];
    return [
      {
        id: "0",
        label: first ? first.name : "",
        files: [...files],
      },
    ];
  }

  return files.map((file, index) => ({
    id: String(index),
    label: file.name,
    files: [file],
  }));
}

/** Split `report.pdf` into `["report", ".pdf"]`; a dotfile has no extension. */
function splitExtension(name: string): [string, string] {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return [name, ""];
  return [name.slice(0, dot), name.slice(dot)];
}

/**
 * Make every output name unique, preserving the first occurrence.
 *
 * Two inputs called `report.pdf` from different folders both produce
 * `report.csv`. Before this, the second silently overwrote the first inside the
 * ZIP and collided as a React key in the result list. Suffixes go before the
 * extension so the file still opens in the right application.
 */
export function dedupeOutputNames(
  outputs: readonly OutputFile[],
): OutputFile[] {
  const seen = new Map<string, number>();

  return outputs.map((output) => {
    const taken = seen.get(output.name);
    if (taken === undefined) {
      seen.set(output.name, 1);
      return output;
    }

    const [stem, extension] = splitExtension(output.name);
    let suffix = taken + 1;
    let candidate = `${stem} (${suffix})${extension}`;
    // The suffixed name can itself already exist, e.g. a genuine "report (2).csv".
    while (seen.has(candidate)) {
      suffix += 1;
      candidate = `${stem} (${suffix})${extension}`;
    }

    seen.set(output.name, suffix);
    seen.set(candidate, 1);
    return { ...output, name: candidate };
  });
}

/**
 * Run every item in sequence.
 *
 * **Sequential, not parallel, and deliberately so.** Peak memory is what fails
 * a browser-only converter, and N parallel runs hold N inputs plus N outputs at
 * once. The worker is single-threaded anyway, so concurrency would buy queueing
 * overhead rather than throughput.
 *
 * **One bad file does not fail the batch.** Each item is caught individually;
 * the loop continues and the caller receives both the outputs that succeeded
 * and the list of failures. Losing nineteen good conversions to one corrupt
 * input is the behaviour this exists to prevent.
 *
 * **Cancelling keeps what finished.** An abort stops the queue and returns the
 * completed outputs with `aborted: true`, rather than discarding the work.
 */
export async function runBatch({
  items,
  run,
  onProgress,
  signal,
}: {
  items: readonly BatchItem[];
  run: BatchRunner;
  onProgress: (report: ProgressReport) => void;
  signal: AbortSignal;
}): Promise<BatchResult> {
  const outputs: OutputFile[] = [];
  const warnings: string[] = [];
  const failures: BatchFailure[] = [];
  const total = items.length;
  let completed = 0;

  for (const [index, item] of items.entries()) {
    if (signal.aborted) {
      return {
        outputs: dedupeOutputNames(outputs),
        warnings,
        failures,
        completed,
        total,
        aborted: true,
      };
    }

    const report = (fraction: number | null): ProgressReport =>
      total === 1
        ? { fraction }
        : {
            // Aggregate across the queue: an item's own 0..1 maps into its slice.
            fraction: fraction === null ? index / total : (index + fraction) / total,
            stepKey: "progress.batchItem",
            stepValues: { current: index + 1, total, name: item.label },
          };

    try {
      const result = await run(item.files, (itemReport) => {
        // A single item keeps the processor's own, more specific step text
        // ("Rendering page 3 of 12"). In a queue, which FILE is being worked on
        // matters more than which page, so the batch step wins.
        onProgress(
          total === 1 ? itemReport : report(itemReport.fraction),
        );
      });

      outputs.push(...result.files);
      warnings.push(...(result.warnings ?? []));
      completed += 1;
      onProgress(report(1));
    } catch (error) {
      // An abort is not an item failure: it ends the queue.
      if (isAbortError(error) || signal.aborted) {
        return {
          outputs: dedupeOutputNames(outputs),
          warnings,
          failures,
          completed,
          total,
          aborted: true,
        };
      }
      failures.push({
        label: item.label,
        message: error instanceof Error ? error.message : "errors.unknown",
      });
    }
  }

  return {
    outputs: dedupeOutputNames(outputs),
    // The same advisory from twenty files is one piece of information, not
    // twenty lines of alert.
    warnings: [...new Set(warnings)],
    failures,
    completed,
    total,
    aborted: false,
  };
}

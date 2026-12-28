/// <reference lib="webworker" />
import * as Comlink from "comlink";
import { loadProcessor, type ProcessorId } from "@/lib/processors/registry";
import type { ProcessorResult, ProgressReport } from "@/types/processor";

/**
 * ONE generic runner worker for every processor.
 *
 * Per-category workers (pdf.worker / image.worker / sheet.worker) would
 * duplicate this progress + abort + transfer plumbing once per category and
 * fracture as categories are added. Instead the processor id is data: the worker
 * dynamic-imports the module on demand, so the worker bundle stays tiny and each
 * converter library is fetched only when first used.
 */

let currentController: AbortController | null = null;

const api = {
  async run(
    processorId: ProcessorId,
    files: File[],
    options: unknown,
    onProgress: (report: ProgressReport) => void,
  ): Promise<ProcessorResult> {
    const controller = new AbortController();
    currentController = controller;

    try {
      const processor = await loadProcessor(processorId);
      const result = await processor.run(
        { files, options: options as never },
        {
          signal: controller.signal,
          // Fire-and-forget across the Comlink proxy; never await a progress
          // tick or the processor stalls on the main thread's event loop.
          onProgress: (report) => {
            void onProgress(report);
          },
        },
      );

      // Hand the output buffers over rather than copying them — a 200 MB merged
      // PDF would otherwise be duplicated across the boundary.
      const transfers = result.files.map((f) => f.data.buffer as ArrayBuffer);
      return Comlink.transfer(result, transfers);
    } finally {
      if (currentController === controller) currentController = null;
    }
  },

  /**
   * Cooperative cancel. Separate Comlink call on the same worker: the in-flight
   * `run` is suspended on I/O, so this message is handled immediately and the
   * processor's next `throwIfAborted` rejects the original promise.
   */
  cancel(): void {
    currentController?.abort();
  },
};

export type RunnerApi = typeof api;

Comlink.expose(api);

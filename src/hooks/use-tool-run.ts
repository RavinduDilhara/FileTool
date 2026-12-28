"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { runProcessor } from "@/lib/worker/client";
import { loadProcessor } from "@/lib/processors/registry";
import { validateSelection } from "@/lib/files/validate";
import { parseMessageKey } from "@/lib/message-keys";
import { planBatch, runBatch, type BatchItem } from "@/lib/run/batch";
import { acceptsManyFiles, defaultOptions } from "@/config/tools";
import { isAbortError, type ProgressReport } from "@/types/processor";
import type { RunFailure, RunState, RunSummary, SelectedFile } from "@/types/run";
import type { ToolConfig } from "@/types/tool";

type Action =
  | { type: "filesAdded"; files: SelectedFile[] }
  | { type: "fileRemoved"; id: string }
  | { type: "reset"; options: Record<string, unknown> }
  | { type: "optionChanged"; name: string; value: unknown }
  | { type: "runStarted" }
  | { type: "progress"; report: ProgressReport }
  | {
      type: "settled";
      outputs: RunState["outputs"];
      warnings: string[];
      failures: RunFailure[];
      summary: RunSummary;
    }
  | { type: "failed"; error: NonNullable<RunState["error"]> }
  | { type: "cancelled" };

function cleared(state: RunState): RunState {
  return {
    ...state,
    error: null,
    outputs: [],
    warnings: [],
    failures: [],
    summary: null,
  };
}

function reducer(state: RunState, action: Action): RunState {
  switch (action.type) {
    case "filesAdded": {
      const files = [...state.files, ...action.files];
      return { ...cleared(state), files, status: files.length ? "ready" : "idle" };
    }
    case "fileRemoved": {
      const files = state.files.filter((f) => f.id !== action.id);
      return { ...state, files, status: files.length ? "ready" : "idle",
        error: null };
    }
    case "optionChanged":
      return {
        ...state,
        options: { ...state.options, [action.name]: action.value },
      };
    case "runStarted":
      return { ...cleared(state), status: "running", progress: { fraction: 0 } };
    case "progress":
      return { ...state, progress: action.report };
    case "settled":
      return {
        ...state,
        status: "done",
        outputs: action.outputs,
        warnings: action.warnings,
        failures: action.failures,
        summary: action.summary,
        progress: { fraction: 1 },
      };
    case "failed":
      return { ...state, status: "error", error: action.error };
    case "cancelled":
      return { ...state, status: state.files.length ? "ready" : "idle",
        progress: { fraction: null } };
    case "reset":
      return initialState(action.options);
  }
}

function initialState(options: Record<string, unknown>): RunState {
  return {
    status: "idle",
    files: [],
    options,
    progress: { fraction: null },
    outputs: [],
    warnings: [],
    failures: [],
    summary: null,
    error: null,
  };
}

/** Processors throw translation keys, optionally in `key:detail` form. */
function toRunError(message: string): NonNullable<RunState["error"]> {
  const { key, values } = parseMessageKey(message, "errors.unknown", "errors.");
  return { messageKey: key, values };
}

/**
 * The entire conversion API surface for the UI.
 *
 * Invariant: File objects live in a ref, never in React state. Only metadata is
 * rendered, so re-renders never retain or copy file contents, and a 200 MB input
 * is referenced exactly once.
 */
export function useToolRun(tool: ToolConfig) {
  const [state, dispatch] = useReducer(reducer, defaultOptions(tool), initialState);
  const fileStore = useRef(new Map<string, File>());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    dispatch({ type: "reset", options: defaultOptions(tool) });
    fileStore.current.clear();
  }, [tool]);

  useEffect(() => {
    const store = fileStore.current;
    return () => {
      abortRef.current?.abort();
      store.clear();
    };
  }, []);

  const addFiles = useCallback(
    (incoming: File[]) => {
      const accepted: SelectedFile[] = [];
      for (const file of incoming) {
        // Per-file checks only (type, emptiness). Count and total-size limits
        // belong to a unit of work, which isn't known until the batch is planned.
        const error = validateSelection([file], tool);
        if (error) {
          dispatch({ type: "failed", error });
          return;
        }
        const id = crypto.randomUUID();
        fileStore.current.set(id, file);
        accepted.push({ id, name: file.name, size: file.size, type: file.type });
      }
      dispatch({ type: "filesAdded", files: accepted });
    },
    [tool],
  );

  const removeFile = useCallback((id: string) => {
    fileStore.current.delete(id);
    dispatch({ type: "fileRemoved", id });
  }, []);

  const setOption = useCallback((name: string, value: unknown) => {
    dispatch({ type: "optionChanged", name, value });
  }, []);

  const reset = useCallback(() => {
    fileStore.current.clear();
    dispatch({ type: "reset", options: defaultOptions(tool) });
  }, [tool]);

  const cancel = useCallback(() => abortRef.current?.abort(), []);

  const start = useCallback(async () => {
    const files = state.files
      .map((meta) => fileStore.current.get(meta.id))
      .filter((file): file is File => file !== undefined);

    const processor = await loadProcessor(tool.processor);
    const items = planBatch(files, acceptsManyFiles(tool));
    if (items.length === 0) {
      dispatch({ type: "failed", error: { messageKey: "errors.noFileSelected" } });
      return;
    }

    /*
     * Validate each unit of work, not the whole selection. For a one-file tool
     * the processor's `maxFiles: 1` applies to each run, so checking 20 files
     * against it would reject a perfectly valid batch of 20 single-file runs.
     */
    const runnable: BatchItem[] = [];
    const rejected: RunFailure[] = [];
    for (const item of items) {
      const invalid = validateSelection(item.files, tool, processor.limits);
      if (invalid) rejected.push({ label: item.label, error: invalid });
      else runnable.push(item);
    }

    if (runnable.length === 0) {
      // Nothing can run: this is a plain error, not a partial result.
      const first = rejected[0];
      dispatch({
        type: "failed",
        error: first ? first.error : { messageKey: "errors.noFileSelected" },
      });
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    dispatch({ type: "runStarted" });

    try {
      const result = await runBatch({
        items: runnable,
        signal: controller.signal,
        onProgress: (report) => dispatch({ type: "progress", report }),
        run: (batchFiles, onProgress) =>
          runProcessor({
            processorId: tool.processor,
            files: batchFiles,
            options: state.options,
            onProgress,
            signal: controller.signal,
          }),
      });

      const failures = [
        ...rejected,
        ...result.failures.map((failure) => ({
          label: failure.label,
          error: toRunError(failure.message),
        })),
      ];

      // A single unit of work that failed is an error, not a partial success:
      // there is no salvaged output to show alongside it.
      if (result.outputs.length === 0) {
        const first = failures[0];
        if (result.aborted) dispatch({ type: "cancelled" });
        else if (first) dispatch({ type: "failed", error: first.error });
        else dispatch({ type: "failed", error: { messageKey: "errors.unknown" } });
        return;
      }

      dispatch({
        type: "settled",
        outputs: result.outputs,
        warnings: result.warnings,
        failures,
        summary: {
          completed: result.completed,
          total: items.length,
          aborted: result.aborted,
        },
      });
    } catch (error) {
      // runBatch absorbs per-item failures, so anything here is a failure of the
      // queue itself (a terminated worker, a dead dynamic import).
      if (isAbortError(error)) {
        dispatch({ type: "cancelled" });
        return;
      }
      dispatch({
        type: "failed",
        error: toRunError(error instanceof Error ? error.message : "errors.unknown"),
      });
    } finally {
      abortRef.current = null;
    }
  }, [state.files, state.options, tool]);

  /**
   * The real `File` behind a `SelectedFile` id.
   *
   * Needed by the interactive panels (`customUi`), which must read the
   * document on the main thread to show its form fields or render its pages
   * before the user has pressed anything. State keeps metadata only, so
   * without this the panels would have no way back to the bytes.
   */
  const getFile = useCallback((id: string) => fileStore.current.get(id), []);

  return { state, addFiles, removeFile, setOption, start, cancel, reset, getFile };
}

export type ToolRunHandle = ReturnType<typeof useToolRun>;

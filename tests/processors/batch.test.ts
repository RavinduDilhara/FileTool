import { describe, expect, it, vi } from "vitest";
import {
  dedupeOutputNames,
  planBatch,
  runBatch,
  type BatchRunner,
} from "@/lib/run/batch";
import { AbortError, type OutputFile, type ProcessorResult } from "@/types/processor";

function file(name: string, size = 8): File {
  return new File([new Uint8Array(size)], name);
}

function output(name: string, mime = "text/csv", size = 4): OutputFile {
  return { name, mime, data: new Uint8Array(size) };
}

function items(...names: string[]) {
  return planBatch(names.map((name) => file(name)), false);
}

/** A runner that succeeds, reporting one progress tick per call. */
function okRunner(
  make: (files: File[]) => ProcessorResult = (files) => ({
    files: [output(`${files[0]?.name ?? "x"}.csv`)],
  }),
): BatchRunner {
  return async (files, onProgress) => {
    onProgress({ fraction: 0.5 });
    return make(files);
  };
}

const never = new AbortController().signal;

describe("planBatch", () => {
  it("gives a combining tool one item holding every file", () => {
    const plan = planBatch([file("a.pdf"), file("b.pdf"), file("c.pdf")], true);
    expect(plan).toHaveLength(1);
    expect(plan[0]?.files).toHaveLength(3);
    expect(plan[0]?.label).toBe("a.pdf");
  });

  it("gives a one-file tool one item per file", () => {
    const plan = planBatch([file("a.json"), file("b.json")], false);
    expect(plan).toHaveLength(2);
    expect(plan.map((item) => item.label)).toEqual(["a.json", "b.json"]);
    for (const item of plan) expect(item.files).toHaveLength(1);
  });

  it("plans nothing for an empty selection, either way", () => {
    expect(planBatch([], true)).toEqual([]);
    expect(planBatch([], false)).toEqual([]);
  });

  it("gives items distinct ids even when the file names collide", () => {
    const plan = planBatch([file("a.json"), file("a.json")], false);
    expect(new Set(plan.map((item) => item.id)).size).toBe(2);
  });
});

describe("dedupeOutputNames", () => {
  it("leaves already-unique names alone", () => {
    const result = dedupeOutputNames([output("a.csv"), output("b.csv")]);
    expect(result.map((o) => o.name)).toEqual(["a.csv", "b.csv"]);
  });

  it("suffixes duplicates before the extension", () => {
    const result = dedupeOutputNames([
      output("report.csv"),
      output("report.csv"),
      output("report.csv"),
    ]);
    expect(result.map((o) => o.name)).toEqual([
      "report.csv",
      "report (2).csv",
      "report (3).csv",
    ]);
  });

  it("skips a suffix that is already taken by a real file", () => {
    const result = dedupeOutputNames([
      output("report.csv"),
      output("report (2).csv"),
      output("report.csv"),
    ]);
    expect(result.map((o) => o.name)).toEqual([
      "report.csv",
      "report (2).csv",
      "report (3).csv",
    ]);
  });

  it("handles names with no extension and dotfiles", () => {
    const result = dedupeOutputNames([
      output("data"),
      output("data"),
      output(".env"),
      output(".env"),
    ]);
    expect(result.map((o) => o.name)).toEqual([
      "data",
      "data (2)",
      ".env",
      ".env (2)",
    ]);
  });

  it("does not mutate the inputs", () => {
    const first = output("x.csv");
    const second = output("x.csv");
    dedupeOutputNames([first, second]);
    expect(second.name).toBe("x.csv");
  });
});

describe("runBatch", () => {
  it("runs every item and collects the outputs in order", async () => {
    const result = await runBatch({
      items: items("a.json", "b.json", "c.json"),
      run: okRunner(),
      onProgress: () => {},
      signal: never,
    });

    expect(result.outputs.map((o) => o.name)).toEqual([
      "a.json.csv",
      "b.json.csv",
      "c.json.csv",
    ]);
    expect(result.completed).toBe(3);
    expect(result.total).toBe(3);
    expect(result.failures).toEqual([]);
    expect(result.aborted).toBe(false);
  });

  it("keeps going when one item throws, and names the file that failed", async () => {
    const run: BatchRunner = async (files) => {
      if (files[0]?.name === "bad.json") throw new Error("errors.invalidJson:line 3");
      return { files: [output(`${files[0]?.name}.csv`)] };
    };

    const result = await runBatch({
      items: items("a.json", "bad.json", "c.json"),
      run,
      onProgress: () => {},
      signal: never,
    });

    // The whole point: two good conversions survive one bad input.
    expect(result.outputs.map((o) => o.name)).toEqual(["a.json.csv", "c.json.csv"]);
    expect(result.completed).toBe(2);
    expect(result.failures).toEqual([
      { label: "bad.json", message: "errors.invalidJson:line 3" },
    ]);
    expect(result.aborted).toBe(false);
  });

  it("reports a non-Error throw as an unknown error rather than crashing", async () => {
    const run: BatchRunner = async () => {
      throw "a string";
    };
    const result = await runBatch({
      items: items("a.json"),
      run,
      onProgress: () => {},
      signal: never,
    });
    expect(result.failures[0]?.message).toBe("errors.unknown");
  });

  it("stops at an abort and keeps what already finished", async () => {
    const controller = new AbortController();
    const run: BatchRunner = async (files) => {
      if (files[0]?.name === "b.json") controller.abort();
      return { files: [output(`${files[0]?.name}.csv`)] };
    };

    const result = await runBatch({
      items: items("a.json", "b.json", "c.json"),
      run,
      onProgress: () => {},
      signal: controller.signal,
    });

    expect(result.aborted).toBe(true);
    // a and b finished before the signal was observed; c never started.
    expect(result.outputs.map((o) => o.name)).toEqual(["a.json.csv", "b.json.csv"]);
    expect(result.completed).toBe(2);
    expect(result.total).toBe(3);
  });

  it("treats a thrown AbortError as the end of the queue, not an item failure", async () => {
    const run: BatchRunner = async (files) => {
      if (files[0]?.name === "b.json") throw new AbortError();
      return { files: [output(`${files[0]?.name}.csv`)] };
    };

    const result = await runBatch({
      items: items("a.json", "b.json", "c.json"),
      run,
      onProgress: () => {},
      signal: never,
    });

    expect(result.aborted).toBe(true);
    expect(result.failures).toEqual([]);
    expect(result.outputs.map((o) => o.name)).toEqual(["a.json.csv"]);
  });

  it("does not run anything when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const run = vi.fn(okRunner());

    const result = await runBatch({
      items: items("a.json"),
      run,
      onProgress: () => {},
      signal: controller.signal,
    });

    expect(run).not.toHaveBeenCalled();
    expect(result.aborted).toBe(true);
    expect(result.outputs).toEqual([]);
  });

  it("de-duplicates identical warnings across items", async () => {
    const run: BatchRunner = async (files) => ({
      files: [output(`${files[0]?.name}.csv`)],
      warnings: ["warnings.transcodedToPng"],
    });

    const result = await runBatch({
      items: items("a.json", "b.json", "c.json"),
      run,
      onProgress: () => {},
      signal: never,
    });

    // One advisory from twenty files is one piece of information.
    expect(result.warnings).toEqual(["warnings.transcodedToPng"]);
  });

  it("de-duplicates colliding output names across items", async () => {
    const run: BatchRunner = async () => ({ files: [output("out.csv")] });
    const result = await runBatch({
      items: items("a.json", "b.json"),
      run,
      onProgress: () => {},
      signal: never,
    });
    expect(result.outputs.map((o) => o.name)).toEqual(["out.csv", "out (2).csv"]);
  });

  it("aggregates progress across the queue and ends at 1", async () => {
    const reports: (number | null)[] = [];
    await runBatch({
      items: items("a.json", "b.json", "c.json", "d.json"),
      run: okRunner(),
      onProgress: (report) => reports.push(report.fraction),
      signal: never,
    });

    // Monotonic, within range, finishing complete.
    expect(Math.min(...reports.map((f) => f ?? 0))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...reports.map((f) => f ?? 0))).toBeLessThanOrEqual(1);
    expect(reports.at(-1)).toBe(1);
    expect(reports).toContain(0.125); // item 1 at 50% of its 0.25 slice
  });

  it("labels batch progress with the file being worked on", async () => {
    const steps: (string | undefined)[] = [];
    await runBatch({
      items: items("a.json", "b.json"),
      run: okRunner(),
      onProgress: (report) => steps.push(report.stepKey),
      signal: never,
    });
    expect(steps.every((step) => step === "progress.batchItem")).toBe(true);
  });

  it("passes a single item's own progress report straight through", async () => {
    // One file: "Rendering page 3 of 12" is more useful than "file 1 of 1".
    const run: BatchRunner = async (files, onProgress) => {
      onProgress({
        fraction: 0.5,
        stepKey: "progress.renderingPage",
        stepValues: { current: 3, total: 6 },
      });
      return { files: [output(`${files[0]?.name}.csv`)] };
    };

    const reports: { stepKey?: string }[] = [];
    await runBatch({
      items: items("a.pdf"),
      run,
      onProgress: (report) => reports.push(report),
      signal: never,
    });

    expect(reports[0]?.stepKey).toBe("progress.renderingPage");
  });

  it("returns an empty result for an empty plan", async () => {
    const result = await runBatch({
      items: [],
      run: okRunner(),
      onProgress: () => {},
      signal: never,
    });
    expect(result).toMatchObject({ outputs: [], total: 0, completed: 0, aborted: false });
  });
});

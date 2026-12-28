import { defineProcessor, type Processor } from "@/types/processor";

type Options = { indent: string; sortKeys: boolean };

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, nested]) => [key, sortValue(nested)]),
    );
  }
  return value;
}

/**
 * Format / validate / optionally key-sort a JSON document.
 *
 * Phase-0 reference implementation for the `main` runtime: trivially fast, so
 * the worker round-trip would cost more than the work itself.
 */
const jsonFormat: Processor<Options> = defineProcessor<Options>({
  id: "jsonFormat",
  runtime: "main",
  limits: { maxFiles: 1, maxTotalBytes: 25 * 1024 * 1024 },

  async run({ files, options }, { onProgress }) {
    const file = files[0];
    if (!file) throw new Error("errors.noFileSelected");

    onProgress({ fraction: 0.2, stepKey: "progress.readingFile" });
    const text = await file.text();

    onProgress({ fraction: 0.6, stepKey: "progress.parsing" });
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "";
      throw new Error(`errors.invalidJson:${detail}`);
    }

    const value = options.sortKeys ? sortValue(parsed) : parsed;
    const indent = options.indent === "tab" ? "\t" : Number(options.indent);
    const formatted = JSON.stringify(value, null, indent as string | number);

    onProgress({ fraction: 1 });
    return {
      files: [
        {
          name: file.name.replace(/\.json$/i, "") + ".formatted.json",
          mime: "application/json",
          data: new TextEncoder().encode(formatted + "\n"),
        },
      ],
    };
  },
});

export default jsonFormat;

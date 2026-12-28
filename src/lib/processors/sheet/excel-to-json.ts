import { defineProcessor, throwIfAborted, type Processor } from "@/types/processor";
import { XLSX, getSheet, readWorkbook, sheetNames } from "./workbook";

type Options = { sheets: string; shape: string; indent: string };

/**
 * Excel -> JSON. `records` uses the first row as keys; `arrays` keeps raw rows,
 * which is the honest choice for sheets without a header.
 */
const excelToJson: Processor<Options> = defineProcessor<Options>({
  id: "excelToJson",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 100 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    const file = files[0];
    if (!file) throw new Error("errors.noFileSelected");

    onProgress({ fraction: 0.3, stepKey: "progress.readingFile" });
    const workbook = readWorkbook(new Uint8Array(await file.arrayBuffer()));
    throwIfAborted(signal);

    const names = sheetNames(workbook);
    const selected = options.sheets === "all" ? names : [names[0]!];

    const extract = (name: string) =>
      options.shape === "arrays"
        ? XLSX.utils.sheet_to_json(getSheet(workbook, name), {
            header: 1,
            blankrows: false,
          })
        : XLSX.utils.sheet_to_json(getSheet(workbook, name), { defval: null });

    const payload =
      selected.length === 1
        ? extract(selected[0]!)
        : Object.fromEntries(selected.map((name) => [name, extract(name)]));

    onProgress({ fraction: 0.9, stepKey: "progress.writingOutput" });
    const indent = options.indent === "tab" ? "\t" : Number(options.indent);
    const json = JSON.stringify(payload, null, indent as string | number);
    onProgress({ fraction: 1 });

    return {
      files: [
        {
          name: file.name.replace(/\.[^.]+$/, "") + ".json",
          mime: "application/json",
          data: new TextEncoder().encode(json + "\n"),
        },
      ],
    };
  },
});

export default excelToJson;

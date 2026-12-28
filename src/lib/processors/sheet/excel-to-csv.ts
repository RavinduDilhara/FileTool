import { defineProcessor, throwIfAborted, type Processor } from "@/types/processor";
import { XLSX, getSheet, readWorkbook, sheetNames } from "./workbook";

type Options = { sheets: string; delimiter: string };

const delimiters: Record<string, string> = {
  comma: ",",
  semicolon: ";",
  tab: "\t",
  pipe: "|",
};

/**
 * Excel -> CSV. `all` emits one CSV per sheet, which the contract supports
 * natively (ProcessorResult.files is a list).
 */
const excelToCsv: Processor<Options> = defineProcessor<Options>({
  id: "excelToCsv",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 100 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    const file = files[0];
    if (!file) throw new Error("errors.noFileSelected");

    onProgress({ fraction: 0.2, stepKey: "progress.readingFile" });
    const workbook = readWorkbook(new Uint8Array(await file.arrayBuffer()));
    throwIfAborted(signal);

    const names = sheetNames(workbook);
    const selected = options.sheets === "all" ? names : [names[0]!];
    const separator = delimiters[options.delimiter] ?? ",";
    const stem = file.name.replace(/\.[^.]+$/, "");
    const outputs = [];

    for (const [index, name] of selected.entries()) {
      throwIfAborted(signal);
      onProgress({
        fraction: 0.2 + (0.8 * index) / selected.length,
        stepKey: "progress.convertingSheet",
        stepValues: { name },
      });

      const csv = XLSX.utils.sheet_to_csv(getSheet(workbook, name), {
        FS: separator,
        blankrows: false,
      });

      outputs.push({
        name: selected.length === 1 ? `${stem}.csv` : `${stem}-${name}.csv`,
        mime: "text/csv",
        data: new TextEncoder().encode(csv),
      });
    }

    onProgress({ fraction: 1 });
    return { files: outputs };
  },
});

export default excelToCsv;

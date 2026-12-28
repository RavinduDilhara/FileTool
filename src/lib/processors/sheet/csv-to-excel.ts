import { defineProcessor, type Processor } from "@/types/processor";
import { parseCsv } from "./csv";
import { safeSheetName, workbookFromRows, XLSX_MIME } from "./workbook";

type Options = { delimiter: string };

const delimiters: Record<string, string> = {
  auto: "",
  comma: ",",
  semicolon: ";",
  tab: "\t",
  pipe: "|",
};

const csvToExcel: Processor<Options> = defineProcessor<Options>({
  id: "csvToExcel",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 80 * 1024 * 1024 },

  async run({ files, options }, { onProgress }) {
    const file = files[0];
    if (!file) throw new Error("errors.noFileSelected");

    onProgress({ fraction: 0.3, stepKey: "progress.readingFile" });
    const text = await file.text();

    onProgress({ fraction: 0.6, stepKey: "progress.parsing" });
    const { rows } = parseCsv(text, delimiters[options.delimiter]);

    onProgress({ fraction: 0.85, stepKey: "progress.writingOutput" });
    const stem = file.name.replace(/\.[^.]+$/, "");
    const data = workbookFromRows(rows, safeSheetName(stem));
    onProgress({ fraction: 1 });

    return { files: [{ name: `${stem}.xlsx`, mime: XLSX_MIME, data }] };
  },
});

export default csvToExcel;

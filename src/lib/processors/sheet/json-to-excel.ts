import { defineProcessor, type Processor } from "@/types/processor";
import { jsonToRecords } from "./csv";
import { safeSheetName, workbookFromRecords, XLSX_MIME } from "./workbook";

type Options = Record<string, never>;

const jsonToExcel: Processor<Options> = defineProcessor<Options>({
  id: "jsonToExcel",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 80 * 1024 * 1024 },

  async run({ files }, { onProgress }) {
    const file = files[0];
    if (!file) throw new Error("errors.noFileSelected");

    onProgress({ fraction: 0.3, stepKey: "progress.readingFile" });
    const text = await file.text();

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (cause) {
      throw new Error(
        `errors.invalidJson:${cause instanceof Error ? cause.message : ""}`,
      );
    }

    onProgress({ fraction: 0.7, stepKey: "progress.writingOutput" });
    const stem = file.name.replace(/\.[^.]+$/, "");
    const data = workbookFromRecords(jsonToRecords(parsed), safeSheetName(stem));
    onProgress({ fraction: 1 });

    return { files: [{ name: `${stem}.xlsx`, mime: XLSX_MIME, data }] };
  },
});

export default jsonToExcel;

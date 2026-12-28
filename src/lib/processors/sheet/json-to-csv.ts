import { defineProcessor, type Processor } from "@/types/processor";
import { jsonToRecords, recordsToRows, unparseCsv } from "./csv";

type Options = { delimiter: string };

const delimiters: Record<string, string> = {
  comma: ",",
  semicolon: ";",
  tab: "\t",
  pipe: "|",
};

const jsonToCsv: Processor<Options> = defineProcessor<Options>({
  id: "jsonToCsv",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 80 * 1024 * 1024 },

  async run({ files, options }, { onProgress }) {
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
    const rows = recordsToRows(jsonToRecords(parsed));
    const csv = unparseCsv(rows, delimiters[options.delimiter] ?? ",");
    onProgress({ fraction: 1 });

    return {
      files: [
        {
          name: file.name.replace(/\.[^.]+$/, "") + ".csv",
          mime: "text/csv",
          data: new TextEncoder().encode(csv + "\r\n"),
        },
      ],
    };
  },
});

export default jsonToCsv;

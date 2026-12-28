import { defineProcessor, type Processor } from "@/types/processor";
import { parseCsv, rowsToRecords } from "./csv";

type Options = { shape: string; indent: string; delimiter: string };

const delimiters: Record<string, string> = {
  auto: "",
  comma: ",",
  semicolon: ";",
  tab: "\t",
  pipe: "|",
};

const csvToJson: Processor<Options> = defineProcessor<Options>({
  id: "csvToJson",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 80 * 1024 * 1024 },

  async run({ files, options }, { onProgress }) {
    const file = files[0];
    if (!file) throw new Error("errors.noFileSelected");

    onProgress({ fraction: 0.3, stepKey: "progress.readingFile" });
    const text = await file.text();

    onProgress({ fraction: 0.6, stepKey: "progress.parsing" });
    const { rows } = parseCsv(text, delimiters[options.delimiter]);
    const payload = options.shape === "arrays" ? rows : rowsToRecords(rows);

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

export default csvToJson;

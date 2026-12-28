import { defineProcessor, throwIfAborted, type Processor } from "@/types/processor";
import { fillForm } from "@/lib/pdf/forms";
import type { FillFormOptions } from "@/types/pdf-edit";

/**
 * Write the values collected by `<PdfFormPanel>` back into the document's
 * AcroForm.
 *
 * The panel already read the fields on the main thread to render the inputs,
 * so this re-reads the file. That is deliberate: passing a parsed pdf-lib
 * document across the worker boundary is not possible, and re-parsing is
 * cheap next to keeping a second copy of the bytes alive in two threads.
 */
const fillPdfForm: Processor<FillFormOptions> = defineProcessor<FillFormOptions>({
  id: "fillPdfForm",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 200 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    const file = files[0];
    if (!file) throw new Error("errors.noFileSelected");

    onProgress({ fraction: 0.1, stepKey: "progress.readingFile" });
    const bytes = new Uint8Array(await file.arrayBuffer());
    throwIfAborted(signal);

    onProgress({ fraction: 0.45, stepKey: "progress.fillingFields" });
    const { bytes: filled, warnings } = await fillForm(
      bytes,
      options.values ?? {},
      options.flatten === true,
    );
    throwIfAborted(signal);

    onProgress({ fraction: 1 });
    return {
      files: [
        {
          name: file.name.replace(/\.pdf$/i, "") + ".filled.pdf",
          mime: "application/pdf",
          data: filled,
        },
      ],
      warnings,
    };
  },
});

export default fillPdfForm;

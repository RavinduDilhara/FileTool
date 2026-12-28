import { defineProcessor, throwIfAborted, type Processor } from "@/types/processor";
import { loadForEditing } from "@/lib/pdf/forms";
import { applyOverlay } from "@/lib/pdf/overlay";
import type { SignOptions } from "@/types/pdf-edit";

/**
 * Stamp signatures, dates and notes onto a PDF.
 *
 * This is a VISUAL signature, not a cryptographic one: it draws on the page,
 * it does not certify the document. A digital signature needs a private key
 * and a certificate chain, neither of which a site with no backend and no
 * accounts can hold. The UI says so plainly rather than letting the word
 * "sign" imply more than it delivers.
 */
const signPdf: Processor<SignOptions> = defineProcessor<SignOptions>({
  id: "signPdf",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 200 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    const file = files[0];
    if (!file) throw new Error("errors.noFileSelected");

    const items = options.items ?? [];
    if (items.length === 0) throw new Error("errors.nothingToPlace");

    onProgress({ fraction: 0.1, stepKey: "progress.readingFile" });
    const bytes = new Uint8Array(await file.arrayBuffer());
    throwIfAborted(signal);

    const doc = await loadForEditing(bytes);
    throwIfAborted(signal);

    const { warnings } = await applyOverlay(doc, items, (fraction) => {
      onProgress({
        fraction: 0.2 + fraction * 0.6,
        stepKey: "progress.placingItems",
      });
    });
    throwIfAborted(signal);

    onProgress({ fraction: 0.9, stepKey: "progress.writingOutput" });
    const data = await doc.save({ useObjectStreams: true });
    onProgress({ fraction: 1 });

    return {
      files: [
        {
          name: file.name.replace(/\.pdf$/i, "") + ".signed.pdf",
          mime: "application/pdf",
          data,
        },
      ],
      warnings,
    };
  },
});

export default signPdf;

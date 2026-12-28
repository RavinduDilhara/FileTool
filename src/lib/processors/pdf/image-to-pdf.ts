import { PDFDocument } from "pdf-lib";
import { defineProcessor, throwIfAborted, type Processor } from "@/types/processor";
import { decodeImage, drawToBytes } from "../image/canvas";
import { fitWithin } from "../image/geometry";

type Options = { pageSize: string; margin: number };

/** Points, at 72 dpi. */
const pageSizes: Record<string, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const imageToPdf: Processor<Options> = defineProcessor<Options>({
  id: "imageToPdf",
  runtime: "worker",
  limits: { maxFiles: 100, maxTotalBytes: 200 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    if (files.length === 0) throw new Error("errors.noFileSelected");

    const doc = await PDFDocument.create();
    const warnings: string[] = [];

    for (const [index, file] of files.entries()) {
      throwIfAborted(signal);
      onProgress({
        fraction: index / files.length,
        stepKey: "progress.addingImage",
        stepValues: { current: index + 1, total: files.length },
      });

      let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer());
      let kind: "jpg" | "png";

      if (file.type === "image/jpeg") {
        kind = "jpg";
      } else if (file.type === "image/png") {
        kind = "png";
      } else {
        // pdf-lib embeds only JPEG and PNG. Anything else (WebP, AVIF…) is
        // transcoded to PNG through the canvas first — lossless, but it does
        // inflate the output for photographic sources.
        const bitmap = await decodeImage(file);
        try {
          bytes = await drawToBytes(
            bitmap,
            bitmap.width,
            bitmap.height,
            "png",
            1,
          );
        } finally {
          bitmap.close();
        }
        kind = "png";
        warnings.push("warnings.transcodedToPng");
      }

      throwIfAborted(signal);
      const embedded =
        kind === "jpg" ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);

      if (options.pageSize === "fit") {
        // One page exactly the size of the image: no letterboxing at all.
        const page = doc.addPage([embedded.width, embedded.height]);
        page.drawImage(embedded, {
          x: 0,
          y: 0,
          width: embedded.width,
          height: embedded.height,
        });
      } else {
        const size = pageSizes[options.pageSize] ?? pageSizes.a4!;
        const page = doc.addPage(size);
        const box = fitWithin(
          embedded.width,
          embedded.height,
          size[0],
          size[1],
          options.margin,
        );
        page.drawImage(embedded, box);
      }
    }

    onProgress({ fraction: 0.95, stepKey: "progress.writingOutput" });
    const data = await doc.save({ useObjectStreams: true });
    onProgress({ fraction: 1 });

    return {
      files: [{ name: "images.pdf", mime: "application/pdf", data }],
      warnings: [...new Set(warnings)],
    };
  },
});

export default imageToPdf;

import { degrees } from "pdf-lib";
import { defineProcessor, throwIfAborted, type Processor } from "@/types/processor";
import { loadSinglePdf } from "./load";
import { parsePageRanges } from "./page-ranges";

type Options = { angle: string; pages: string };

/**
 * Rotate pages. The angle is ADDED to any existing rotation, so a page already
 * at 90° rotated by 90° ends at 180° rather than snapping back to 90°.
 */
const rotatePdf: Processor<Options> = defineProcessor<Options>({
  id: "rotatePdf",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 200 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    const { doc, file } = await loadSinglePdf(files, signal);

    const delta = Number(options.angle);
    if (![90, 180, 270].includes(delta)) {
      throw new Error("errors.invalidRotation");
    }

    const indices = parsePageRanges(options.pages, doc.getPageCount());
    for (const [position, index] of indices.entries()) {
      throwIfAborted(signal);
      onProgress({
        fraction: position / indices.length,
        stepKey: "progress.rotatingPages",
      });

      const page = doc.getPage(index);
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + delta) % 360));
    }

    onProgress({ fraction: 0.9, stepKey: "progress.writingOutput" });
    const data = await doc.save({ useObjectStreams: true });
    onProgress({ fraction: 1 });

    return {
      files: [
        {
          name: file.name.replace(/\.pdf$/i, "") + ".rotated.pdf",
          mime: "application/pdf",
          data,
        },
      ],
    };
  },
});

export default rotatePdf;

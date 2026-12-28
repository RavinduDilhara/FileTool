import { defineProcessor, throwIfAborted, type Processor } from "@/types/processor";
import {
  extensionForFormat,
  isImageFormat,
  toQuality,
  type ImageFormat,
} from "../image/geometry";
import { mimeForFormat, needsOpaqueBackground } from "../image/geometry";
import { numberedName, parsePageRanges } from "./page-ranges";
import { loadPdfJs, PDF_DOCUMENT_OPTIONS } from "@/lib/pdf/worker";

type Options = { format: string; scale: number; quality: number; pages: string };

/**
 * Render PDF pages to images via pdf.js.
 *
 * pdf.js spawns its own worker, so this runs a NESTED worker (we are already
 * off the main thread). Supported in Chrome 69+, Firefox 55+ and Safari 16.4+.
 *
 * Rendering targets an OffscreenCanvas. pdf.js types `canvas` as
 * `HTMLCanvasElement`, so the documented escape hatch is `canvas: null` plus an
 * explicit `canvasContext` — hence the cast below.
 */
const pdfToImage: Processor<Options> = defineProcessor<Options>({
  id: "pdfToImage",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 100 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    const file = files[0];
    if (!file) throw new Error("errors.noFileSelected");

    const format: ImageFormat = isImageFormat(options.format)
      ? options.format
      : "jpeg";
    const quality = toQuality(options.quality);
    const scale = Math.min(Math.max(options.scale, 0.5), 4);

    const pdfjs = await loadPdfJs();

    onProgress({ fraction: 0.05, stepKey: "progress.readingFile" });
    const data = new Uint8Array(await file.arrayBuffer());
    throwIfAborted(signal);

    const loadingTask = pdfjs.getDocument({ ...PDF_DOCUMENT_OPTIONS, data });
    let document;
    try {
      document = await loadingTask.promise;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      if (/password/i.test(message)) throw new Error("errors.pdfEncrypted");
      throw new Error("errors.pdfUnreadable");
    }

    try {
      const indices = parsePageRanges(options.pages, document.numPages);
      const outputs = [];

      for (const [position, index] of indices.entries()) {
        throwIfAborted(signal);
        onProgress({
          fraction: position / indices.length,
          stepKey: "progress.renderingPage",
          stepValues: { current: position + 1, total: indices.length },
        });

        const page = await document.getPage(index + 1);
        const viewport = page.getViewport({ scale });
        const canvas = new OffscreenCanvas(
          Math.ceil(viewport.width),
          Math.ceil(viewport.height),
        );
        const context = canvas.getContext("2d");
        if (!context) throw new Error("errors.canvasUnavailable");

        if (needsOpaqueBackground(format)) {
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, canvas.width, canvas.height);
        }

        await page.render({
          canvas: null,
          canvasContext: context as unknown as CanvasRenderingContext2D,
          viewport,
        }).promise;
        page.cleanup();

        const blob = await canvas.convertToBlob({
          type: mimeForFormat(format),
          quality: format === "png" ? undefined : quality,
        });

        outputs.push({
          name: numberedName(
            file.name,
            position,
            indices.length,
            extensionForFormat(format),
          ),
          mime: mimeForFormat(format),
          data: new Uint8Array(await blob.arrayBuffer()),
        });
      }

      onProgress({ fraction: 1 });
      return { files: outputs };
    } finally {
      // Aborts outstanding work AND terminates the nested pdf.js worker.
      // `document.cleanup()` alone would leave that worker running.
      await loadingTask.destroy();
    }
  },
});

export default pdfToImage;

import { defineProcessor, throwIfAborted, type Processor } from "@/types/processor";
import { decodeImage, drawToBytes } from "./canvas";
import {
  computeResizeDimensions,
  extensionForFormat,
  isImageFormat,
  renameExtension,
  toQuality,
} from "./geometry";

type Options = { quality: number; maxWidth: number; format: string };

/**
 * Re-encode at a lower quality, optionally capping the long edge.
 *
 * Warns rather than silently shipping a bigger file: re-encoding an already
 * optimised JPEG at high quality often grows it.
 */
const imageCompress: Processor<Options> = defineProcessor<Options>({
  id: "imageCompress",
  runtime: "worker",
  limits: { maxFiles: 30, maxTotalBytes: 150 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    const quality = toQuality(options.quality);
    const outputs = [];
    const warnings: string[] = [];

    for (const [index, file] of files.entries()) {
      throwIfAborted(signal);
      onProgress({
        fraction: index / files.length,
        stepKey: "progress.compressingImage",
        stepValues: { current: index + 1, total: files.length },
      });

      const bitmap = await decodeImage(file);
      try {
        // "keep" means re-encode in the source format; fall back to jpeg when
        // the source type is unknown or not one we can write.
        const sourceFormat = file.type.replace("image/", "");
        const chosen =
          options.format === "keep" && isImageFormat(sourceFormat)
            ? sourceFormat
            : isImageFormat(options.format)
              ? options.format
              : "jpeg";

        const cap = options.maxWidth > 0 ? options.maxWidth : bitmap.width;
        const { width, height } = computeResizeDimensions(
          bitmap.width,
          bitmap.height,
          Math.min(cap, bitmap.width),
          bitmap.height,
          "width",
        );

        const data = await drawToBytes(bitmap, width, height, chosen, quality);
        if (data.byteLength >= file.size) {
          warnings.push(`warnings.compressionGrewFile:${file.name}`);
        }

        outputs.push({
          name: renameExtension(file.name, extensionForFormat(chosen)),
          mime: `image/${chosen}`,
          data,
        });
      } finally {
        bitmap.close();
      }
    }

    onProgress({ fraction: 1 });
    return { files: outputs, warnings };
  },
});

export default imageCompress;

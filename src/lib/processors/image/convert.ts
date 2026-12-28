import { defineProcessor, throwIfAborted, type Processor } from "@/types/processor";
import { decodeImage, drawToBytes } from "./canvas";
import {
  extensionForFormat,
  isImageFormat,
  renameExtension,
  toQuality,
} from "./geometry";

type Options = { format: string; quality: number };

/**
 * Convert between PNG / JPEG / WebP at the original dimensions.
 *
 * Several registry slugs (jpg-to-png, png-to-jpg, webp-to-jpg …) point at this
 * one processor with different default options — good for SEO, one code path.
 */
const imageConvert: Processor<Options> = defineProcessor<Options>({
  id: "imageConvert",
  runtime: "worker",
  limits: { maxFiles: 30, maxTotalBytes: 150 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    if (!isImageFormat(options.format)) {
      throw new Error("errors.unsupportedOutputFormat");
    }
    const format = options.format;
    const quality = toQuality(options.quality);
    const outputs = [];

    for (const [index, file] of files.entries()) {
      throwIfAborted(signal);
      onProgress({
        fraction: index / files.length,
        stepKey: "progress.convertingImage",
        stepValues: { current: index + 1, total: files.length },
      });

      const bitmap = await decodeImage(file);
      try {
        const data = await drawToBytes(
          bitmap,
          bitmap.width,
          bitmap.height,
          format,
          quality,
        );
        outputs.push({
          name: renameExtension(file.name, extensionForFormat(format)),
          mime: `image/${format}`,
          data,
        });
      } finally {
        // ImageBitmaps hold decoded pixels outside the JS heap; GC alone is too
        // lazy to keep a 30-image batch inside the browser's memory ceiling.
        bitmap.close();
      }
    }

    onProgress({ fraction: 1 });
    return { files: outputs };
  },
});

export default imageConvert;

import { defineProcessor, throwIfAborted, type Processor } from "@/types/processor";
import { decodeImage, drawToBytes } from "./canvas";
import {
  computeResizeDimensions,
  extensionForFormat,
  isImageFormat,
  renameExtension,
  toQuality,
  type ResizeMode,
} from "./geometry";

type Options = {
  mode: string;
  width: number;
  height: number;
  quality: number;
};

const modes: ResizeMode[] = ["fit", "stretch", "width", "height"];

const imageResize: Processor<Options> = defineProcessor<Options>({
  id: "imageResize",
  runtime: "worker",
  limits: { maxFiles: 30, maxTotalBytes: 150 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    const mode = modes.includes(options.mode as ResizeMode)
      ? (options.mode as ResizeMode)
      : "fit";
    const quality = toQuality(options.quality);
    const outputs = [];

    for (const [index, file] of files.entries()) {
      throwIfAborted(signal);
      onProgress({
        fraction: index / files.length,
        stepKey: "progress.resizingImage",
        stepValues: { current: index + 1, total: files.length },
      });

      const bitmap = await decodeImage(file);
      try {
        const { width, height } = computeResizeDimensions(
          bitmap.width,
          bitmap.height,
          options.width,
          options.height,
          mode,
        );
        const sourceFormat = file.type.replace("image/", "");
        const format = isImageFormat(sourceFormat) ? sourceFormat : "png";

        const data = await drawToBytes(bitmap, width, height, format, quality);
        outputs.push({
          name: renameExtension(file.name, extensionForFormat(format)),
          mime: `image/${format}`,
          data,
        });
      } finally {
        bitmap.close();
      }
    }

    onProgress({ fraction: 1 });
    return { files: outputs };
  },
});

export default imageResize;

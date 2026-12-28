import type { ImageFormat } from "./geometry";
import { mimeForFormat, needsOpaqueBackground } from "./geometry";

/**
 * The thin canvas layer. Runs inside the worker via OffscreenCanvas, which is
 * why no image processor needs the `main` runtime.
 */

export async function decodeImage(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch {
    throw new Error("errors.imageDecodeFailed");
  }
}

export async function drawToBytes(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  format: ImageFormat,
  quality: number,
): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("errors.canvasUnavailable");

  if (needsOpaqueBackground(format)) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, width, height);

  const blob = await canvas.convertToBlob({
    type: mimeForFormat(format),
    // `quality` is ignored for png, which is lossless.
    quality: format === "png" ? undefined : quality,
  });
  return new Uint8Array(await blob.arrayBuffer());
}

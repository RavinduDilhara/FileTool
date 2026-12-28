/**
 * Pure geometry + format helpers.
 *
 * Deliberately separated from the canvas code: `OffscreenCanvas` and
 * `createImageBitmap` don't exist in Node, so this is the part that CAN be unit
 * tested. The canvas wrappers stay thin enough to verify in a browser.
 */

export type Box = { width: number; height: number; x: number; y: number };

/** Scale to fit inside a box, preserving aspect ratio, centred, never upscaled. */
export function fitWithin(
  srcWidth: number,
  srcHeight: number,
  boxWidth: number,
  boxHeight: number,
  margin = 0,
): Box {
  const availableWidth = Math.max(boxWidth - margin * 2, 1);
  const availableHeight = Math.max(boxHeight - margin * 2, 1);
  const scale = Math.min(availableWidth / srcWidth, availableHeight / srcHeight, 1);
  const width = srcWidth * scale;
  const height = srcHeight * scale;
  return { width, height, x: (boxWidth - width) / 2, y: (boxHeight - height) / 2 };
}

export type ResizeMode = "fit" | "stretch" | "width" | "height";

/**
 * Target dimensions for the resize tool. Returns integers >= 1 — a zero-pixel
 * canvas throws, and fractional dimensions round differently across browsers.
 */
export function computeResizeDimensions(
  srcWidth: number,
  srcHeight: number,
  targetWidth: number,
  targetHeight: number,
  mode: ResizeMode,
): { width: number; height: number } {
  const clamp = (value: number) => Math.max(1, Math.round(value));
  const ratio = srcWidth / srcHeight;

  switch (mode) {
    case "stretch":
      return { width: clamp(targetWidth), height: clamp(targetHeight) };
    case "width":
      return { width: clamp(targetWidth), height: clamp(targetWidth / ratio) };
    case "height":
      return { width: clamp(targetHeight * ratio), height: clamp(targetHeight) };
    case "fit": {
      const scale = Math.min(targetWidth / srcWidth, targetHeight / srcHeight);
      return { width: clamp(srcWidth * scale), height: clamp(srcHeight * scale) };
    }
  }
}

export const imageFormats = ["png", "jpeg", "webp"] as const;
export type ImageFormat = (typeof imageFormats)[number];

export function isImageFormat(value: string): value is ImageFormat {
  return (imageFormats as readonly string[]).includes(value);
}

export function mimeForFormat(format: ImageFormat): string {
  return `image/${format}`;
}

/** jpg vs jpeg: users expect the extension they asked for. */
export function extensionForFormat(format: ImageFormat): string {
  return format === "jpeg" ? "jpg" : format;
}

export function renameExtension(name: string, extension: string): string {
  return `${name.replace(/\.[^.]+$/, "")}.${extension}`;
}

/**
 * JPEG has no alpha channel: drawing a transparent PNG onto a JPEG canvas
 * yields black where it should be white unless the canvas is pre-filled.
 */
export function needsOpaqueBackground(format: ImageFormat): boolean {
  return format === "jpeg";
}

/** Clamp a 0..100 percentage setting to the 0..1 canvas quality scale. */
export function toQuality(percent: number): number {
  return Math.min(1, Math.max(0.01, percent / 100));
}

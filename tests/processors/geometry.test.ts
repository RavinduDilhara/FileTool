import { describe, expect, it } from "vitest";
import {
  computeResizeDimensions,
  fitWithin,
  extensionForFormat,
  isImageFormat,
  needsOpaqueBackground,
  renameExtension,
  toQuality,
} from "@/lib/processors/image/geometry";

describe("fitWithin", () => {
  it("centres a landscape image in a portrait box", () => {
    // Source must exceed the box; fitWithin never upscales (asserted below).
    const box = fitWithin(800, 400, 400, 800);
    expect(box.width).toBe(400);
    expect(box.height).toBe(200);
    expect(box.x).toBe(0);
    expect(box.y).toBe(300);
  });

  it("never upscales", () => {
    const box = fitWithin(50, 50, 400, 400);
    expect(box.width).toBe(50);
    expect(box.height).toBe(50);
  });

  it("accounts for the margin on both edges", () => {
    const box = fitWithin(400, 400, 200, 200, 20);
    expect(box.width).toBe(160);
    expect(box.x).toBe(20);
  });
});

describe("computeResizeDimensions", () => {
  it("fit keeps the aspect ratio inside both bounds", () => {
    expect(computeResizeDimensions(1000, 500, 400, 400, "fit")).toEqual({
      width: 400,
      height: 200,
    });
  });

  it("width derives the height from the ratio", () => {
    expect(computeResizeDimensions(1000, 500, 300, 999, "width")).toEqual({
      width: 300,
      height: 150,
    });
  });

  it("height derives the width from the ratio", () => {
    expect(computeResizeDimensions(1000, 500, 999, 250, "height")).toEqual({
      width: 500,
      height: 250,
    });
  });

  it("stretch ignores the ratio", () => {
    expect(computeResizeDimensions(1000, 500, 123, 456, "stretch")).toEqual({
      width: 123,
      height: 456,
    });
  });

  it("never returns zero — a zero-pixel canvas throws", () => {
    const { width, height } = computeResizeDimensions(1000, 1, 1, 1, "width");
    expect(width).toBeGreaterThanOrEqual(1);
    expect(height).toBeGreaterThanOrEqual(1);
  });

  it("returns integers", () => {
    const { width, height } = computeResizeDimensions(1000, 333, 500, 500, "fit");
    expect(Number.isInteger(width)).toBe(true);
    expect(Number.isInteger(height)).toBe(true);
  });
});

describe("format helpers", () => {
  it("maps jpeg to the .jpg extension users expect", () => {
    expect(extensionForFormat("jpeg")).toBe("jpg");
    expect(extensionForFormat("png")).toBe("png");
  });

  it("only JPEG needs an opaque background", () => {
    expect(needsOpaqueBackground("jpeg")).toBe(true);
    expect(needsOpaqueBackground("png")).toBe(false);
    expect(needsOpaqueBackground("webp")).toBe(false);
  });

  it("validates output formats", () => {
    expect(isImageFormat("webp")).toBe(true);
    expect(isImageFormat("gif")).toBe(false);
  });

  it("replaces only the final extension", () => {
    expect(renameExtension("my.photo.jpeg", "png")).toBe("my.photo.png");
  });

  it("clamps quality into the canvas 0..1 range", () => {
    expect(toQuality(80)).toBeCloseTo(0.8);
    expect(toQuality(0)).toBeGreaterThan(0);
    expect(toQuality(500)).toBe(1);
  });
});

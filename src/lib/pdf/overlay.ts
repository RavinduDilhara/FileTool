import { degrees, rgb, StandardFonts, type PDFDocument, type PDFFont } from "pdf-lib";
import type { OverlayItem } from "@/types/pdf-edit";
import {
  fitFontSize,
  normaliseRotation,
  parseHexColor,
  placeOnPage,
  type PageBox,
} from "@/lib/pdf/geometry";

/**
 * Stamp signatures, dates and notes onto pages.
 *
 * All the arithmetic lives in `geometry.ts` and is unit-tested there; this
 * file is the thin pdf-lib adapter, and is deliberately the only place that
 * knows about `degrees()`, embedding and image formats.
 */

export type OverlayResult = { warnings: string[] };

/** PNG is what the signature pad produces; JPEG is what an upload often is. */
function isJpeg(data: Uint8Array): boolean {
  return data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
}

function boxOf(page: { getSize(): { width: number; height: number }; getRotation(): { angle: number } }): PageBox {
  const { width, height } = page.getSize();
  return { width, height, rotation: normaliseRotation(page.getRotation().angle) };
}

export async function applyOverlay(
  doc: PDFDocument,
  items: readonly OverlayItem[],
  onProgress?: (fraction: number) => void,
): Promise<OverlayResult> {
  const warnings: string[] = [];
  const pages = doc.getPages();

  // Embedded lazily and once: a document with only image signatures should
  // not carry a font it never draws with.
  let font: PDFFont | null = null;
  const helvetica = async () => (font ??= await doc.embedFont(StandardFonts.Helvetica));

  for (const [index, item] of items.entries()) {
    onProgress?.(items.length === 0 ? 1 : index / items.length);

    const page = pages[item.page];
    if (!page) {
      warnings.push(`warnings.overlayPageMissing:page=${item.page + 1}`);
      continue;
    }

    const box = boxOf(page);
    const at = placeOnPage(item, box);

    if (item.kind === "image") {
      try {
        const image = isJpeg(item.data)
          ? await doc.embedJpg(item.data)
          : await doc.embedPng(item.data);
        page.drawImage(image, {
          x: at.x,
          y: at.y,
          width: at.width,
          height: at.height,
          rotate: degrees(at.rotate),
        });
      } catch {
        warnings.push("warnings.overlayImageFailed");
      }
      continue;
    }

    const text = item.text.trim();
    if (text.length === 0) continue;

    try {
      const embedded = await helvetica();
      // `item.size` is the user's choice; shrink it if the box is too small,
      // because overflowing text would run off the signature line.
      const size = fitFontSize(
        text,
        { width: at.width, height: at.height },
        (value, candidate) => embedded.widthOfTextAtSize(value, candidate),
        item.size,
      );
      const colour = parseHexColor(item.color);
      // Sit the baseline inside the box rather than on its lower edge.
      const baseline = Math.max(0, (at.height - embedded.heightAtSize(size)) / 2);
      const offset = rotatedOffset(at.rotate, baseline);

      page.drawText(text, {
        x: at.x + offset.x,
        y: at.y + offset.y,
        size,
        font: embedded,
        color: rgb(colour.r, colour.g, colour.b),
        rotate: degrees(at.rotate),
      });
    } catch {
      // Overwhelmingly: a character Helvetica's WinAnsi encoding cannot carry.
      warnings.push("warnings.overlayTextFailed");
    }
  }

  onProgress?.(1);
  return { warnings };
}

/**
 * Nudge the draw origin "up" in the object's own frame.
 *
 * pdf-lib rotates about the draw origin, so on a rotated page "up" is not the
 * user-space +y axis. Integer cos/sin because the angle is always a multiple
 * of 90 and floating-point noise here shows up as a blurred baseline.
 */
function rotatedOffset(rotate: number, up: number): { x: number; y: number } {
  const rad = (rotate * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  // Local (0, up) rotated by `rotate`.
  return { x: -up * sin, y: up * cos };
}

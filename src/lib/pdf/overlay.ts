import {
  degrees,
  rgb,
  LineCapStyle,
  PDFString,
  StandardFonts,
  type PDFDocument,
  type PDFFont,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import type { FontFamily, OverlayItem } from "@/types/pdf-edit";
import {
  fitFontSize,
  localPointOnPage,
  normaliseRotation,
  parseHexColor,
  placeOnPage,
  userExtents,
  wrapText,
  type PageBox,
  type Placement,
} from "@/lib/pdf/geometry";

/**
 * Stamp annotations onto pages: signatures, text, notes, stamps, highlights,
 * shapes and freehand ink.
 *
 * All the arithmetic lives in `geometry.ts` and is unit-tested there; this
 * file is the thin pdf-lib adapter, and is deliberately the only place that
 * knows about `degrees()`, font embedding and image formats.
 *
 * Every item is drawn inside its own try/catch and a failure becomes a
 * warning rather than an exception. One unembeddable character in one note
 * must not cost the user the other forty things they placed.
 */

export type OverlayResult = { warnings: string[] };

/** PNG is what the signature pad produces; JPEG is what an upload often is. */
function isJpeg(data: Uint8Array): boolean {
  return data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
}

function boxOf(page: PDFPage): PageBox {
  const { width, height } = page.getSize();
  return { width, height, rotation: normaliseRotation(page.getRotation().angle) };
}

function colour(hex: string): RGB {
  const { r, g, b } = parseHexColor(hex);
  return rgb(r, g, b);
}

/** The standard-14 member for a family and weight. No font file needed. */
function standardFont(
  family: FontFamily = "helvetica",
  bold = false,
  italic = false,
): StandardFonts {
  if (family === "times") {
    if (bold && italic) return StandardFonts.TimesRomanBoldItalic;
    if (bold) return StandardFonts.TimesRomanBold;
    if (italic) return StandardFonts.TimesRomanItalic;
    return StandardFonts.TimesRoman;
  }
  if (family === "courier") {
    if (bold && italic) return StandardFonts.CourierBoldOblique;
    if (bold) return StandardFonts.CourierBold;
    if (italic) return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (bold && italic) return StandardFonts.HelveticaBoldOblique;
  if (bold) return StandardFonts.HelveticaBold;
  if (italic) return StandardFonts.HelveticaOblique;
  return StandardFonts.Helvetica;
}

export async function applyOverlay(
  doc: PDFDocument,
  items: readonly OverlayItem[],
  onProgress?: (fraction: number) => void,
): Promise<OverlayResult> {
  const warnings: string[] = [];
  const pages = doc.getPages();

  /*
   * Fonts are embedded lazily and memoised by name: a document carrying forty
   * notes in one family should embed one font, and a document carrying only
   * image signatures should embed none at all.
   */
  const fonts = new Map<StandardFonts, Promise<PDFFont>>();
  const fontFor = (name: StandardFonts): Promise<PDFFont> => {
    const existing = fonts.get(name);
    if (existing) return existing;
    const embedding = doc.embedFont(name);
    fonts.set(name, embedding);
    return embedding;
  };

  for (const [index, item] of items.entries()) {
    onProgress?.(items.length === 0 ? 1 : index / items.length);

    const page = pages[item.page];
    if (!page) {
      warnings.push(`warnings.overlayPageMissing:page=${item.page + 1}`);
      continue;
    }

    const box = boxOf(page);
    const at = placeOnPage(item, box);

    try {
      switch (item.kind) {
        case "image":
          await drawImage(doc, page, item.data, at);
          break;
        case "text":
          await drawTextItem(page, item, at, fontFor);
          break;
        case "replace":
          await drawReplacement(page, item, at, fontFor);
          break;
        case "note":
          await drawNote(page, item, at, fontFor);
          break;
        case "highlight":
          page.drawRectangle({
            x: at.x,
            y: at.y,
            width: at.width,
            height: at.height,
            color: colour(item.color),
            opacity: clamp01(item.opacity),
            rotate: degrees(at.rotate),
          });
          break;
        case "shape":
          drawShape(page, item, at, box);
          break;
        case "ink":
          drawInk(page, item, box);
          break;
        case "link":
          drawLink(doc, page, item, box);
          break;
      }
    } catch {
      warnings.push(warningFor(item.kind));
    }
  }

  onProgress?.(1);
  return { warnings };
}

function warningFor(kind: OverlayItem["kind"]): string {
  return kind === "image"
    ? "warnings.overlayImageFailed"
    : kind === "link"
      ? "warnings.overlayLinkFailed"
      : kind === "text" || kind === "note" || kind === "replace"
      ? "warnings.overlayTextFailed"
      : "warnings.overlayShapeFailed";
}

async function drawImage(
  doc: PDFDocument,
  page: PDFPage,
  data: Uint8Array,
  at: Placement,
) {
  const image = isJpeg(data) ? await doc.embedJpg(data) : await doc.embedPng(data);
  page.drawImage(image, {
    x: at.x,
    y: at.y,
    width: at.width,
    height: at.height,
    rotate: degrees(at.rotate),
  });
}

async function drawTextItem(
  page: PDFPage,
  item: Extract<OverlayItem, { kind: "text" }>,
  at: Placement,
  fontFor: (name: StandardFonts) => Promise<PDFFont>,
) {
  const text = item.text.trim();
  if (text.length === 0) return;

  const font = await fontFor(standardFont(item.font, item.bold, item.italic));

  // `item.size` is the user's choice; shrink it if the box is too small,
  // because overflowing text would run off the signature line.
  const size = fitFontSize(
    text,
    { width: at.width, height: at.height },
    (value, candidate) => font.widthOfTextAtSize(value, candidate),
    item.size,
  );

  // Sit the baseline inside the box rather than on its lower edge.
  const up = Math.max(0, (at.height - font.heightAtSize(size)) / 2);
  const across = alignOffset(
    item.align ?? "left",
    at.width,
    font.widthOfTextAtSize(text, size),
  );
  const offset = rotatedOffset(at.rotate, up, across);

  page.drawText(text, {
    x: at.x + offset.x,
    y: at.y + offset.y,
    size,
    font,
    color: colour(item.color),
    rotate: degrees(at.rotate),
  });
}

/**
 * Replace a run of the document's own text.
 *
 * Two draws, in this order and never apart: an opaque patch in the colour
 * sampled from behind the original, then the new wording on the ORIGINAL
 * baseline. Putting the baseline back where the document had it is the whole
 * trick - a replacement set a couple of points high or low reads as obviously
 * pasted on, even when the font and colour match.
 *
 * The text is NOT shrunk to fit. Longer wording overflows to the right, where
 * the user can see it and either widen the box - which covers more of the
 * original line - or choose a smaller size. Silently shrinking would make a
 * replaced word a different size from the rest of its sentence, which is
 * worse and much harder to notice.
 */
async function drawReplacement(
  page: PDFPage,
  item: Extract<OverlayItem, { kind: "replace" }>,
  at: Placement,
  fontFor: (name: StandardFonts) => Promise<PDFFont>,
) {
  page.drawRectangle({
    x: at.x,
    y: at.y,
    width: at.width,
    height: at.height,
    color: colour(item.background),
    rotate: degrees(at.rotate),
  });

  const text = item.text;
  if (text.trim().length === 0) return;

  const font = await fontFor(standardFont(item.font, item.bold, item.italic));
  // `baseline` runs DOWN from the top of the box; pdf-lib draws UP from the
  // bottom, so the two are complements of each other.
  const up = at.height * (1 - clamp01(item.baseline));
  const offset = rotatedOffset(at.rotate, up, 0);

  page.drawText(text, {
    x: at.x + offset.x,
    y: at.y + offset.y,
    size: item.size,
    font,
    color: colour(item.color),
    rotate: degrees(at.rotate),
  });
}

/**
 * A sticky note or a rubber stamp: a panel with wrapped text inside it.
 *
 * The two share a renderer because they differ only in whether the emphasis
 * is the fill or the border, and splitting them would mean maintaining the
 * same wrapping and clipping logic twice.
 */
async function drawNote(
  page: PDFPage,
  item: Extract<OverlayItem, { kind: "note" }>,
  at: Placement,
  fontFor: (name: StandardFonts) => Promise<PDFFont>,
) {
  const isStamp = item.variant === "stamp";
  const font = await fontFor(standardFont(item.font, isStamp, false));

  page.drawRectangle({
    x: at.x,
    y: at.y,
    width: at.width,
    height: at.height,
    color: colour(item.background),
    opacity: isStamp ? 0.12 : 0.92,
    borderColor: colour(item.color),
    borderWidth: isStamp ? 2.5 : 0.75,
    borderOpacity: 1,
    rotate: degrees(at.rotate),
  });

  const text = item.text.trim();
  if (text.length === 0) return;

  const padding = Math.min(6, at.width / 8, at.height / 8);
  const inner = Math.max(1, at.width - padding * 2);
  const size = Math.max(4, item.size);
  const lineHeight = font.heightAtSize(size) * 1.18;

  const lines = wrapText(text, inner, (value) =>
    font.widthOfTextAtSize(value, size),
  );
  // Clip rather than overflow: the box is what the user drew.
  const fits = Math.max(1, Math.floor((at.height - padding) / lineHeight));
  const shown = lines.slice(0, fits);

  // Top line first, measured down from the top edge of the box.
  let fromTop = padding + font.heightAtSize(size) * 0.82;
  for (const line of shown) {
    const up = at.height - fromTop;
    const across = isStamp
      ? alignOffset("center", at.width, font.widthOfTextAtSize(line, size))
      : padding;
    const offset = rotatedOffset(at.rotate, up, across);
    page.drawText(line, {
      x: at.x + offset.x,
      y: at.y + offset.y,
      size,
      font,
      color: colour(item.color),
      rotate: degrees(at.rotate),
    });
    fromTop += lineHeight;
  }
}

function drawShape(
  page: PDFPage,
  item: Extract<OverlayItem, { kind: "shape" }>,
  at: Placement,
  box: PageBox,
) {
  const opacity = clamp01(item.opacity);
  const border = colour(item.color);
  const fill = item.fill === null ? undefined : colour(item.fill);

  if (item.shape === "rect") {
    page.drawRectangle({
      x: at.x,
      y: at.y,
      width: at.width,
      height: at.height,
      borderColor: border,
      borderWidth: item.lineWidth,
      borderOpacity: opacity,
      ...(fill ? { color: fill, opacity } : {}),
      rotate: degrees(at.rotate),
    });
    return;
  }

  /*
   * An ellipse is drawn about its CENTRE and takes no `rotate`, so the centre
   * is mapped point-wise and the half-extents are swapped on a quarter-turned
   * page. `placeOnPage` cannot help here, which is exactly why
   * `pointOnPage`/`userExtents` exist alongside it.
   */
  const centre = localPointOnPage({ x: 0.5, y: 0.5 }, item, box);
  const { xScale, yScale } = userExtents(item, box);

  page.drawEllipse({
    x: centre.x,
    y: centre.y,
    xScale,
    yScale,
    borderColor: border,
    borderWidth: item.lineWidth,
    borderOpacity: opacity,
    ...(fill ? { color: fill, opacity } : {}),
  });
}

/**
 * Freehand ink, and the straight line that is two points of it.
 *
 * Drawn as a run of segments rather than one path: pdf-lib's `drawSvgPath`
 * takes its own coordinate convention and would need the whole stroke
 * re-expressed, while every vertex has to be mapped through the page rotation
 * individually anyway.
 */
function drawInk(
  page: PDFPage,
  item: Extract<OverlayItem, { kind: "ink" }>,
  box: PageBox,
) {
  const color = colour(item.color);
  const opacity = clamp01(item.opacity);

  for (const stroke of item.strokes) {
    if (stroke.length === 0) continue;

    // A tap with no movement: draw a dot so it is not silently lost.
    if (stroke.length === 1) {
      const only = localPointOnPage(stroke[0]!, item, box);
      page.drawCircle({
        x: only.x,
        y: only.y,
        size: item.lineWidth / 2,
        color,
        opacity,
      });
      continue;
    }

    let previous = localPointOnPage(stroke[0]!, item, box);
    for (const point of stroke.slice(1)) {
      const next = localPointOnPage(point, item, box);
      page.drawLine({
        start: previous,
        end: next,
        thickness: item.lineWidth,
        color,
        opacity,
        lineCap: LineCapStyle.Round,
      });
      previous = next;
    }
  }
}

/**
 * A clickable link.
 *
 * pdf-lib has no helper for this, so the annotation dictionary is built by
 * hand and registered on the page. /Rect is in USER space and axis-aligned -
 * there is no rotation to apply to it, which is why the corners are mapped
 * point-wise rather than through `placeOnPage`'s pre-rotated placement.
 *
 * /Border is zeroed because viewers draw an ugly black frame otherwise; the
 * visible cue, if the user wants one, is the underline we draw ourselves.
 */
function drawLink(
  doc: PDFDocument,
  page: PDFPage,
  item: Extract<OverlayItem, { kind: "link" }>,
  box: PageBox,
) {
  const url = item.url.trim();

  if (item.underline) {
    const left = localPointOnPage({ x: 0, y: 1 }, item, box);
    const right = localPointOnPage({ x: 1, y: 1 }, item, box);
    page.drawLine({
      start: left,
      end: right,
      thickness: 0.75,
      color: colour(item.color),
      lineCap: LineCapStyle.Butt,
    });
  }

  if (url.length === 0) return;

  // The two opposite corners, mapped individually: /Rect is axis-aligned in
  // user space whatever the page's rotation happens to be.
  const a = localPointOnPage({ x: 0, y: 0 }, item, box);
  const b = localPointOnPage({ x: 1, y: 1 }, item, box);

  const annotation = doc.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [
      Math.min(a.x, b.x),
      Math.min(a.y, b.y),
      Math.max(a.x, b.x),
      Math.max(a.y, b.y),
    ],
    Border: [0, 0, 0],
    F: 4, // Print: the annotation is part of the document, not a comment.
    A: {
      Type: "Action",
      S: "URI",
      URI: PDFString.of(url),
    },
  });

  page.node.addAnnot(doc.context.register(annotation));
}

/** Where a line of `width` starts inside a box of `total`. */
function alignOffset(
  align: "left" | "center" | "right",
  total: number,
  width: number,
): number {
  if (align === "center") return Math.max(0, (total - width) / 2);
  if (align === "right") return Math.max(0, total - width);
  return 0;
}

/**
 * Nudge the draw origin within the object's own frame.
 *
 * pdf-lib rotates about the draw origin, so on a rotated page "up" and
 * "across" are not the user-space axes. Integer cos/sin because the angle is
 * always a multiple of 90 and floating-point noise here shows up as a blurred
 * baseline.
 */
function rotatedOffset(
  rotate: number,
  up: number,
  across = 0,
): { x: number; y: number } {
  const rad = (rotate * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  // Local (across, up) rotated by `rotate`.
  return { x: across * cos - up * sin, y: across * sin + up * cos };
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

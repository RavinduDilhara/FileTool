import type { FontFamily } from "@/types/pdf-edit";

/**
 * Reading the document's OWN text well enough to put it back.
 *
 * A PDF has no paragraphs. It has glyphs at coordinates, in fonts that are
 * usually embedded as partial subsets, so there is nothing to "edit" in the
 * word-processor sense. What there IS, for any PDF with a real text layer, is
 * enough information to say: this run of characters sits here, at this size,
 * on this baseline, in a font of roughly this shape. That is sufficient to
 * cover the run over and retype it - which is what every browser-based PDF
 * editor means by "edit text", including the commercial ones.
 *
 * Everything here is pure and takes plain numbers, so the arithmetic that
 * decides WHERE a replacement lands is unit-tested rather than eyeballed in a
 * browser. The pdf.js plumbing lives in the hook that calls it.
 */

export type TextRun = {
  id: string;
  /** Normalised to the page, origin top-left, in the page's own orientation. */
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  /** Points. */
  size: number;
  font: FontFamily;
  bold: boolean;
  italic: boolean;
  /** Where the baseline sits, as a fraction down from the top of the box. */
  baseline: number;
};

/* pdf.js reports these per style; a font with no metrics table gets neither,
   and these are the figures pdf.js itself falls back to. */
const DEFAULT_ASCENT = 0.75;
const DEFAULT_DESCENT = -0.25;

/** Beyond this the run is not axis-aligned and cannot be boxed. */
const MAX_SKEW = 0.01;

export type RunGeometry = {
  x: number;
  y: number;
  width: number;
  height: number;
  baseline: number;
  size: number;
};

/**
 * Where one pdf.js text item sits, normalised to the page.
 *
 * `tx` is the item's transform already combined with the viewport's, which is
 * what pdf.js's own text layer works from. Returns `null` for rotated or
 * degenerate runs: the editor's boxes are axis-aligned, and offering to edit
 * a run it would then place sideways is worse than not offering it.
 */
export function runGeometry(
  tx: readonly number[],
  /** pdf.js `item.width`, in text-space units. */
  itemWidth: number,
  style: { ascent?: number; descent?: number } | undefined,
  viewport: { width: number; height: number; scale: number },
): RunGeometry | null {
  const [a, b, c, d, e, f] = tx;
  if (
    a === undefined || b === undefined || c === undefined ||
    d === undefined || e === undefined || f === undefined
  ) {
    return null;
  }

  // Rotated or sheared text: a horizontal box would not cover it.
  if (Math.abs(b) > MAX_SKEW * Math.abs(a || 1)) return null;

  const fontHeight = Math.hypot(c, d);
  if (!(fontHeight > 0)) return null;

  const ascent = style?.ascent ?? DEFAULT_ASCENT;
  const descent = style?.descent ?? DEFAULT_DESCENT;
  const span = ascent - descent;
  if (!(span > 0)) return null;

  const height = fontHeight * span;
  const top = f - fontHeight * ascent;
  const width = itemWidth * viewport.scale;
  if (!(width > 0) || viewport.width <= 0 || viewport.height <= 0) return null;

  return {
    x: e / viewport.width,
    y: top / viewport.height,
    width: width / viewport.width,
    height: height / viewport.height,
    baseline: ascent / span,
    size: fontHeight / viewport.scale,
  };
}

/**
 * Which standard-14 family, and which weight, to stand in with.
 *
 * pdf.js hands back a CSS-ish family from the font's own descriptor plus, when
 * it can resolve it, the embedded font's real name - typically something like
 * `ABCDEF+Arial-BoldMT`. The subset prefix carries no information; the suffix
 * carries all of it.
 */
export function classifyFont(
  fontFamily: string | undefined,
  fontName: string | undefined,
): { font: FontFamily; bold: boolean; italic: boolean } {
  const name = (fontName ?? "").replace(/^[A-Z]{6}\+/, "").toLowerCase();
  const family = `${fontFamily ?? ""} ${name}`.toLowerCase();

  const font: FontFamily = /mono|courier|consol/.test(family)
    ? "courier"
    : /serif|times|roman|georgia|garamond|book|minion/.test(family) &&
        !/sans-serif/.test(fontFamily ?? "")
      ? "times"
      : "helvetica";

  return {
    font,
    bold: /bold|black|heavy|semib|demi|[-_]bd\b/.test(name),
    italic: /italic|oblique|[-_]it\b/.test(name),
  };
}

/**
 * Join neighbouring runs into something a person would call a line.
 *
 * pdf.js emits a text item per drawing operation, so one sentence routinely
 * arrives as eight fragments split at kerning pairs. Offering those as eight
 * separate things to edit would be useless.
 *
 * Runs are merged only when they share a baseline, a size and a font. A bold
 * word in the middle of a sentence therefore stays its own chunk - which is
 * the right call, because the replacement can only carry ONE weight, and
 * flattening the sentence would quietly un-bold it.
 *
 * Whitespace-only runs are dropped BEFORE any merging, not after. pdf.js
 * synthesises one of them for the gap between two columns: a single space
 * character whose box is as wide as the whole gap. Letting it act as glue
 * merged a laid-out table row - `Date paid` ... `September 30, 2026` - into
 * one box holding a single space, so retyping it dragged the value column
 * back against its label. Dropping them first leaves the real gap visible to
 * `mergeable`, which then reads it for what it is: a column boundary.
 */
export function groupIntoLines(runs: TextRun[]): TextRun[] {
  const sorted = runs.filter((run) => run.text.trim().length > 0).sort((p, q) => {
    const byLine = baselineOf(p) - baselineOf(q);
    return Math.abs(byLine) > p.height * 0.3 ? byLine : p.x - q.x;
  });

  const lines: TextRun[] = [];

  for (const run of sorted) {
    const previous = lines.at(-1);
    if (previous && mergeable(previous, run)) {
      lines[lines.length - 1] = merge(previous, run);
    } else {
      lines.push({ ...run });
    }
  }

  return lines.filter((line) => line.text.trim().length > 0);
}

function baselineOf(run: TextRun): number {
  return run.y + run.height * run.baseline;
}

function mergeable(left: TextRun, right: TextRun): boolean {
  const sameLine =
    Math.abs(baselineOf(left) - baselineOf(right)) < left.height * 0.3;
  const sameStyle =
    left.font === right.font &&
    left.bold === right.bold &&
    left.italic === right.italic &&
    Math.abs(left.size - right.size) <= left.size * 0.05;

  const gap = right.x - (left.x + left.width);
  // A negative gap is overlap, which kerning produces constantly; a large
  // positive one is a column boundary, not a space.
  const adjacent = gap > -left.width && gap < left.height * 1.5;

  return sameLine && sameStyle && adjacent && right.x >= left.x;
}

function merge(left: TextRun, right: TextRun): TextRun {
  const gap = right.x - (left.x + left.width);
  const needsSpace =
    gap > left.height * 0.18 &&
    !left.text.endsWith(" ") &&
    !right.text.startsWith(" ");

  const top = Math.min(left.y, right.y);
  const bottom = Math.max(left.y + left.height, right.y + right.height);
  const baseline = baselineOf(left);

  return {
    ...left,
    text: left.text + (needsSpace ? " " : "") + right.text,
    y: top,
    height: bottom - top,
    width: right.x + right.width - left.x,
    // Keep the ORIGINAL baseline in absolute terms; the box may have grown
    // upwards to take in a taller fragment, which would otherwise slide the
    // replacement down the page.
    baseline: bottom - top > 0 ? (baseline - top) / (bottom - top) : left.baseline,
  };
}

/* ------------------------------------------------------------------ */
/* Colour sampling                                                     */
/* ------------------------------------------------------------------ */

export type RunColours = { text: string; background: string };

/** 5 bits per channel: enough to tell ink from paper, few enough to cluster. */
const BITS = 3;
const LEVELS = 1 << (8 - BITS);

/**
 * Guess a run's ink and paper colours from the pixels it was rendered into.
 *
 * `getTextContent` reports no colour at all - it is a text extraction API, not
 * a rendering one - so the only place the information exists is the canvas
 * pdf.js just painted. On a line of text the paper is overwhelmingly the most
 * common colour, and the ink is the colour furthest from it that still covers
 * a meaningful number of pixels. Taking the single most extreme pixel instead
 * would pick an anti-aliasing artefact.
 */
export function sampleColours(
  pixels: Uint8ClampedArray | number[],
  options: { minShare?: number } = {},
): RunColours {
  const minShare = options.minShare ?? 0.01;
  const counts = new Map<number, number>();
  let total = 0;

  for (let index = 0; index + 3 < pixels.length; index += 4) {
    // Fully transparent pixels are the page showing through, not paint.
    if ((pixels[index + 3] ?? 0) < 8) continue;
    const key = quantise(pixels[index] ?? 0, pixels[index + 1] ?? 0, pixels[index + 2] ?? 0);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    total += 1;
  }

  if (total === 0) return { text: "#000000", background: "#ffffff" };

  let background = 0;
  let best = -1;
  for (const [key, count] of counts) {
    if (count > best) {
      best = count;
      background = key;
    }
  }

  const paper = unquantise(background);
  let ink = paper;
  let furthest = -1;
  for (const [key, count] of counts) {
    if (count < total * minShare) continue;
    const candidate = unquantise(key);
    const distance = squaredDistance(candidate, paper);
    if (distance > furthest) {
      furthest = distance;
      ink = candidate;
    }
  }

  // An empty-looking run - or one whose ink did not clear the threshold -
  // gets the readable default for its paper rather than paper-on-paper.
  if (furthest <= 0) {
    ink = luminance(paper) > 140 ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 };
  }

  return { text: toHex(ink), background: toHex(paper) };
}

type Rgb = { r: number; g: number; b: number };

function quantise(r: number, g: number, b: number): number {
  return ((r >> BITS) << 10) | ((g >> BITS) << 5) | (b >> BITS);
}

function unquantise(key: number): Rgb {
  const scale = 255 / (LEVELS - 1);
  return {
    r: Math.round(((key >> 10) & (LEVELS - 1)) * scale),
    g: Math.round(((key >> 5) & (LEVELS - 1)) * scale),
    b: Math.round((key & (LEVELS - 1)) * scale),
  };
}

function squaredDistance(a: Rgb, b: Rgb): number {
  return (a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2;
}

function luminance({ r, g, b }: Rgb): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function toHex({ r, g, b }: Rgb): string {
  const pair = (value: number) =>
    Math.min(Math.max(Math.round(value), 0), 255).toString(16).padStart(2, "0");
  return `#${pair(r)}${pair(g)}${pair(b)}`;
}

/**
 * Compose two PDF transformation matrices, `[a b c d e f]`.
 *
 * pdf.js exposes this as `Util.transform`, but reaching into its internals
 * for six multiplications ties the editor to an API that is not part of the
 * published surface. Six lines, and they can be unit-tested.
 */
export function combineTransforms(
  outer: readonly number[],
  inner: readonly number[],
): number[] {
  const [a1 = 0, b1 = 0, c1 = 0, d1 = 0, e1 = 0, f1 = 0] = outer;
  const [a2 = 0, b2 = 0, c2 = 0, d2 = 0, e2 = 0, f2 = 0] = inner;

  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

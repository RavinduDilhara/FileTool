/**
 * Placing an overlay on a PDF page.
 *
 * Pure, and separated from every pdf-lib call so it can be unit-tested in
 * Node. The arithmetic is the part that is easy to get wrong and invisible
 * when wrong: a signature half a page off, or upside down on a scanned
 * document, looks like a bug in the drawing code rather than in the mapping.
 *
 * Two coordinate systems meet here:
 *
 *   DISPLAYED   what the user saw when they dragged the box. Origin top-left,
 *               y grows downward, normalised 0..1. Matches the DOM, and
 *               matches what pdf.js rendered - which is the ROTATED page.
 *   USER SPACE  what pdf-lib draws into. Origin bottom-left, y grows upward,
 *               measured in points, and NOT rotated: a page carrying
 *               /Rotate 90 still has its unrotated media box here.
 */

/** Multiples of 90; anything else is normalised into one. */
export type PageRotation = 0 | 90 | 180 | 270;

export type PageBox = {
  /** Unrotated media box, in points. */
  width: number;
  height: number;
  rotation: PageRotation;
};

/** A box in displayed space: normalised, origin top-left. */
export type NormalisedRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type Placement = {
  /** Draw origin in user space, in points. */
  x: number;
  y: number;
  /** Size of the object BEFORE rotation, in points. */
  width: number;
  height: number;
  /** Counter-clockwise, which is pdf-lib's `degrees()` convention. */
  rotate: PageRotation;
};

/** PDF allows any multiple of 90, positive or negative, and `/Rotate 450`. */
export function normaliseRotation(angle: number): PageRotation {
  const snapped = (Math.round(angle / 90) * 90) % 360;
  const positive = snapped < 0 ? snapped + 360 : snapped;
  return positive as PageRotation;
}

/** The page's size as the reader SEES it: rotation swaps the axes. */
export function displayedSize(page: PageBox): { width: number; height: number } {
  return page.rotation % 180 === 0
    ? { width: page.width, height: page.height }
    : { width: page.height, height: page.width };
}

/**
 * Map a box the user drew on the rendered page into a pdf-lib draw call.
 *
 * For a rotated page the object is also pre-rotated, so that the viewer's own
 * rotation leaves it upright. The draw origin moves accordingly, because
 * pdf-lib rotates about that origin rather than about the box's centre.
 *
 * The four cases are each derived rather than guessed, and
 * `tests/processors/pdf-geometry.test.ts` checks every one by round-tripping
 * the corners back into displayed space.
 */
export function placeOnPage(rect: NormalisedRect, page: PageBox): Placement {
  const displayed = displayedSize(page);

  // Displayed box, in points, origin BOTTOM-left (still the rotated page).
  const w = rect.width * displayed.width;
  const h = rect.height * displayed.height;
  const dx = rect.x * displayed.width;
  const dy = displayed.height - rect.y * displayed.height - h;

  switch (page.rotation) {
    case 0:
      return { x: dx, y: dy, width: w, height: h, rotate: 0 };
    case 90:
      return { x: displayed.height - dy, y: dx, width: w, height: h, rotate: 90 };
    case 180:
      return {
        x: displayed.width - dx,
        y: displayed.height - dy,
        width: w,
        height: h,
        rotate: 180,
      };
    case 270:
      return { x: dy, y: displayed.width - dx, width: w, height: h, rotate: 270 };
  }
}

/**
 * Inverse of `placeOnPage`, for tests and for re-opening a saved placement.
 *
 * Kept next to the forward transform on purpose: a round-trip is the only
 * check that actually proves the rotation cases, and splitting the two across
 * files is how they drift.
 */
export function unplaceOnPage(placement: Placement, page: PageBox): NormalisedRect {
  const displayed = displayedSize(page);
  const { x, y, width: w, height: h } = placement;

  let dx: number;
  let dy: number;
  switch (page.rotation) {
    case 0:
      dx = x;
      dy = y;
      break;
    case 90:
      dx = y;
      dy = displayed.height - x;
      break;
    case 180:
      dx = displayed.width - x;
      dy = displayed.height - y;
      break;
    case 270:
      dx = displayed.width - y;
      dy = x;
      break;
  }

  return {
    x: dx / displayed.width,
    y: (displayed.height - dy - h) / displayed.height,
    width: w / displayed.width,
    height: h / displayed.height,
  };
}

/** `#rrggbb` (or `#rgb`) to the 0..1 triple pdf-lib's `rgb()` wants. */
export function parseHexColor(hex: string): { r: number; g: number; b: number } {
  const value = hex.trim().replace(/^#/, "");
  const full =
    value.length === 3
      ? value
          .split("")
          .map((c) => c + c)
          .join("")
      : value;

  if (!/^[0-9a-fA-F]{6}$/.test(full)) return { r: 0, g: 0, b: 0 };

  return {
    r: parseInt(full.slice(0, 2), 16) / 255,
    g: parseInt(full.slice(2, 4), 16) / 255,
    b: parseInt(full.slice(4, 6), 16) / 255,
  };
}

/**
 * Largest font size that fits `text` in `box`, never above `max`.
 *
 * A typed signature or a date has to sit inside the box the user drew, and
 * silently overflowing it is worse than being a little small.
 */
export function fitFontSize(
  text: string,
  box: { width: number; height: number },
  measure: (text: string, size: number) => number,
  max = 72,
): number {
  if (text.length === 0) return Math.min(max, box.height);

  // Cap by height first - cheap, and usually the binding constraint.
  let size = Math.min(max, box.height);
  while (size > 1 && measure(text, size) > box.width) size -= 0.5;
  return Math.max(1, size);
}

/** A drag in progress: where the box was when the gesture started. */
export type DragStart = NormalisedRect;

/**
 * Where a dragged box lands, computed ABSOLUTELY from the gesture's start.
 *
 * Deliberately a pure function of (start, delta): calling it twice with the
 * same delta must give the same answer. The resize handle used to accumulate
 * deltas into the live item instead, and because a captured pointermove is
 * delivered to the handle AND bubbles to its parent, the handler ran twice per
 * event - the second call saw a stale box and a zero delta and wrote the
 * original size straight back, so the handle appeared dead.
 *
 * `lockAspect` keeps a signature the shape it was drawn; text is free-form.
 */
export function dragRect(
  start: DragStart,
  delta: { x: number; y: number },
  mode: "move" | "resize",
  lockAspect: boolean,
  min: { width: number; height: number } = { width: 0.03, height: 0.01 },
): NormalisedRect {
  if (mode === "move") {
    return {
      ...start,
      x: clamp(start.x + delta.x, 0, 1 - start.width),
      y: clamp(start.y + delta.y, 0, 1 - start.height),
    };
  }

  let width = clamp(start.width + delta.x, min.width, 1 - start.x);
  let height: number;

  if (lockAspect && start.width > 0) {
    const ratio = start.height / start.width;
    height = width * ratio;
    if (start.y + height > 1) {
      height = 1 - start.y;
      width = ratio === 0 ? width : height / ratio;
    }
    height = Math.max(height, min.height);
  } else {
    height = clamp(start.height + delta.y, min.height, 1 - start.y);
  }

  return { x: start.x, y: start.y, width, height };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * A single point in displayed space mapped into user space.
 *
 * `placeOnPage` is enough for anything pdf-lib can draw with a `rotate`
 * option, but freehand ink and ellipses have no such option: every vertex has
 * to be mapped itself. The four cases are the same derivation as
 * `placeOnPage`, which maps a box by mapping its bottom-left corner - so this
 * is that corner's arithmetic, pulled out and shared rather than copied.
 */
export function pointOnPage(
  point: { x: number; y: number },
  page: PageBox,
): { x: number; y: number } {
  const displayed = displayedSize(page);
  const dx = point.x * displayed.width;
  // Displayed space with a BOTTOM-left origin, still on the rotated page.
  const dy = displayed.height - point.y * displayed.height;

  switch (page.rotation) {
    case 0:
      return { x: dx, y: dy };
    case 90:
      return { x: displayed.height - dy, y: dx };
    case 180:
      return { x: displayed.width - dx, y: displayed.height - dy };
    case 270:
      return { x: dy, y: displayed.width - dx };
  }
}

/**
 * Where an item's own 0..1 local coordinates land on the page.
 *
 * Ink strokes are stored local to their box, which is what makes dragging and
 * resizing a scribble work with exactly the same code as dragging a
 * signature: the box moves, the stroke follows.
 */
export function localPointOnPage(
  local: { x: number; y: number },
  box: NormalisedRect,
  page: PageBox,
): { x: number; y: number } {
  return pointOnPage(
    {
      x: box.x + local.x * box.width,
      y: box.y + local.y * box.height,
    },
    page,
  );
}

/** Half-extents of a box in USER space - rotation swaps the two axes. */
export function userExtents(
  rect: NormalisedRect,
  page: PageBox,
): { xScale: number; yScale: number } {
  const displayed = displayedSize(page);
  const w = (rect.width * displayed.width) / 2;
  const h = (rect.height * displayed.height) / 2;
  return page.rotation % 180 === 0
    ? { xScale: w, yScale: h }
    : { xScale: h, yScale: w };
}

/**
 * Greedy word wrap to a pixel width.
 *
 * Notes and stamps hold a sentence rather than a label, and a sentence that
 * silently ran off the right edge of its box would be worse than a small one.
 * A word longer than the whole line (a URL, a hash) is broken by character
 * rather than left to overflow.
 */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (value: string) => number,
): string[] {
  const lines: string[] = [];

  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";

    for (const word of paragraph.split(/\s+/).filter((w) => w.length > 0)) {
      const candidate = line.length === 0 ? word : `${line} ${word}`;
      if (measure(candidate) <= maxWidth || line.length === 0) {
        // A single word wider than the box still has to go somewhere; break
        // it rather than emit a line that overflows.
        if (line.length === 0 && measure(word) > maxWidth) {
          const pieces = breakWord(word, maxWidth, measure);
          lines.push(...pieces.slice(0, -1));
          line = pieces.at(-1) ?? "";
          continue;
        }
        line = candidate;
      } else {
        lines.push(line);
        line = word;
      }
    }

    lines.push(line);
  }

  return lines;
}

function breakWord(
  word: string,
  maxWidth: number,
  measure: (value: string) => number,
): string[] {
  const pieces: string[] = [];
  let piece = "";

  for (const char of word) {
    if (piece.length > 0 && measure(piece + char) > maxWidth) {
      pieces.push(piece);
      piece = char;
    } else {
      piece += char;
    }
  }

  pieces.push(piece);
  return pieces;
}

/**
 * Undo a preview rotation applied with a CSS transform.
 *
 * The editor stores every placement against the page's OWN orientation, but
 * shows the page turned by however much the user has rotated it. Without
 * these two, dragging anything on a rotated page moves it sideways - and the
 * bug only appears after someone presses rotate, which is exactly the kind of
 * thing that ships.
 *
 * `u`/`v` are 0..1 within the rotated box as it appears on screen.
 */
export function unrotatePoint(
  u: number,
  v: number,
  rotation: PageRotation,
): { x: number; y: number } {
  switch (rotation) {
    case 0:
      return { x: u, y: v };
    case 90:
      return { x: v, y: 1 - u };
    case 180:
      return { x: 1 - u, y: 1 - v };
    case 270:
      return { x: 1 - v, y: u };
  }
}

/**
 * The same inverse for a DELTA rather than a point.
 *
 * A vector has no origin to flip about, so this is the plain inverse
 * rotation - and the axes are normalised by the unrotated page, which is why
 * the two cannot share an implementation.
 */
export function unrotateDelta(
  screen: { x: number; y: number },
  rotation: PageRotation,
  /** Size of the page as DISPLAYED, in pixels. */
  displayed: { width: number; height: number },
): { x: number; y: number } {
  // Screen pixels into the page's own axes, still in pixels.
  const local =
    rotation === 0
      ? { x: screen.x, y: screen.y }
      : rotation === 90
        ? { x: screen.y, y: -screen.x }
        : rotation === 180
          ? { x: -screen.x, y: -screen.y }
          : { x: -screen.y, y: screen.x };

  // The unrotated page's pixel size: a quarter turn swaps the axes.
  const width = rotation % 180 === 0 ? displayed.width : displayed.height;
  const height = rotation % 180 === 0 ? displayed.height : displayed.width;

  return { x: width === 0 ? 0 : local.x / width, y: height === 0 ? 0 : local.y / height };
}

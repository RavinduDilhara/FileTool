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

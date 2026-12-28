import { describe, expect, it } from "vitest";
import {
  localPointOnPage,
  pointOnPage,
  placeOnPage,
  unrotateDelta,
  unrotatePoint,
  userExtents,
  wrapText,
  type PageBox,
  type PageRotation,
} from "@/lib/pdf/geometry";

const ROTATIONS: PageRotation[] = [0, 90, 180, 270];
const A4 = { width: 595, height: 842 };

function close(a: number, b: number, tolerance = 1e-9) {
  expect(Math.abs(a - b)).toBeLessThan(tolerance);
}

/**
 * `pointOnPage` has to agree with `placeOnPage`, because the two are used on
 * the same page by different item kinds - a rectangle through one, a freehand
 * stroke through the other. If they ever disagreed, ink would land somewhere
 * a rectangle drawn over the same spot did not.
 */
describe("pointOnPage", () => {
  it.each(ROTATIONS)("agrees with placeOnPage at rotation %i", (rotation) => {
    const page: PageBox = { ...A4, rotation };
    const rect = { x: 0.2, y: 0.3, width: 0.4, height: 0.25 };

    const placed = placeOnPage(rect, page);
    // placeOnPage maps the box's bottom-left corner in displayed space.
    const corner = pointOnPage({ x: rect.x, y: rect.y + rect.height }, page);

    close(placed.x, corner.x, 1e-6);
    close(placed.y, corner.y, 1e-6);
  });

  it.each(ROTATIONS)("keeps points inside the media box at rotation %i", (rotation) => {
    const page: PageBox = { ...A4, rotation };
    for (const x of [0, 0.5, 1]) {
      for (const y of [0, 0.5, 1]) {
        const point = pointOnPage({ x, y }, page);
        expect(point.x).toBeGreaterThanOrEqual(-1e-9);
        expect(point.x).toBeLessThanOrEqual(A4.width + 1e-9);
        expect(point.y).toBeGreaterThanOrEqual(-1e-9);
        expect(point.y).toBeLessThanOrEqual(A4.height + 1e-9);
      }
    }
  });
});

describe("localPointOnPage", () => {
  it("maps an item's own corners onto the item's box", () => {
    const page: PageBox = { ...A4, rotation: 0 };
    const box = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 };

    const topLeft = localPointOnPage({ x: 0, y: 0 }, box, page);
    close(topLeft.x, 0.1 * A4.width);
    close(topLeft.y, A4.height - 0.2 * A4.height);

    const bottomRight = localPointOnPage({ x: 1, y: 1 }, box, page);
    close(bottomRight.x, 0.4 * A4.width);
    close(bottomRight.y, A4.height - 0.6 * A4.height);
  });
});

describe("userExtents", () => {
  const rect = { x: 0, y: 0, width: 0.5, height: 0.25 };

  it("is half the box, in points, on an upright page", () => {
    const { xScale, yScale } = userExtents(rect, { ...A4, rotation: 0 });
    close(xScale, (0.5 * A4.width) / 2);
    close(yScale, (0.25 * A4.height) / 2);
  });

  /*
   * An ellipse takes no `rotate`, so on a quarter-turned page the half-extents
   * themselves have to swap axes. Without this an ellipse drawn over a
   * rectangle on a sideways page comes out the wrong shape.
   */
  it("swaps the axes on a quarter-turned page", () => {
    const { xScale, yScale } = userExtents(rect, { ...A4, rotation: 90 });
    close(xScale, (0.25 * A4.width) / 2);
    close(yScale, (0.5 * A4.height) / 2);
  });
});

/**
 * The preview inverse. A page shown rotated is a CSS transform over an
 * unrotated layer, so every pointer position and every drag delta has to come
 * back through these before it touches a stored coordinate. Get it wrong and
 * dragging a signature on a rotated page moves it sideways - a bug that only
 * appears after someone presses rotate.
 */
describe("unrotatePoint", () => {
  it("is the identity on an upright page", () => {
    expect(unrotatePoint(0.3, 0.7, 0)).toEqual({ x: 0.3, y: 0.7 });
  });

  it.each(ROTATIONS)("sends the displayed top-left back to a corner at %i", (rotation) => {
    const { x, y } = unrotatePoint(0, 0, rotation);
    expect([0, 1]).toContain(x);
    expect([0, 1]).toContain(y);
  });

  it("puts the page's own top-left where the quarter turn leaves it", () => {
    // Turning the page 90 degrees clockwise sends its top-left corner to the
    // top-RIGHT of what the user sees.
    expect(unrotatePoint(1, 0, 90)).toEqual({ x: 0, y: 0 });
    expect(unrotatePoint(1, 1, 180)).toEqual({ x: 0, y: 0 });
    expect(unrotatePoint(0, 1, 270)).toEqual({ x: 0, y: 0 });
  });

  it("is its own inverse at 180 degrees", () => {
    const once = unrotatePoint(0.25, 0.6, 180);
    const twice = unrotatePoint(once.x, once.y, 180);
    close(twice.x, 0.25);
    close(twice.y, 0.6);
  });

  it("composes 90 and 270 back to the identity", () => {
    const once = unrotatePoint(0.25, 0.6, 90);
    const back = unrotatePoint(once.x, once.y, 270);
    close(back.x, 0.25);
    close(back.y, 0.6);
  });
});

describe("unrotateDelta", () => {
  const displayed = { width: 400, height: 600 };

  it("is a plain normalisation when the page is upright", () => {
    const delta = unrotateDelta({ x: 40, y: 60 }, 0, displayed);
    close(delta.x, 0.1);
    close(delta.y, 0.1);
  });

  it("maps a rightward drag to DOWN the page at 90 degrees", () => {
    // The page is turned clockwise, so screen-right runs along the page's
    // own -y axis. Normalised by the page's own height, which is the
    // displayed WIDTH.
    const delta = unrotateDelta({ x: 40, y: 0 }, 90, displayed);
    close(delta.x, 0);
    close(delta.y, -40 / displayed.width);
  });

  it("inverts both axes at 180 degrees", () => {
    const delta = unrotateDelta({ x: 40, y: 60 }, 180, displayed);
    close(delta.x, -0.1);
    close(delta.y, -0.1);
  });

  it("maps a rightward drag to UP the page at 270 degrees", () => {
    const delta = unrotateDelta({ x: 40, y: 0 }, 270, displayed);
    close(delta.x, 0);
    close(delta.y, 40 / displayed.width);
  });

  it("never divides by zero on an unmeasured surface", () => {
    const delta = unrotateDelta({ x: 10, y: 10 }, 90, { width: 0, height: 0 });
    expect(delta).toEqual({ x: 0, y: 0 });
  });
});

/** A fixed-width stand-in for a font: every character is one unit wide. */
const monospace = (value: string) => value.length;

describe("wrapText", () => {
  it("keeps a short line in one piece", () => {
    expect(wrapText("hello there", 20, monospace)).toEqual(["hello there"]);
  });

  it("breaks between words", () => {
    expect(wrapText("one two three four", 9, monospace)).toEqual([
      "one two",
      "three",
      "four",
    ]);
  });

  it("honours explicit newlines", () => {
    expect(wrapText("one\ntwo", 50, monospace)).toEqual(["one", "two"]);
  });

  it("breaks a word that is wider than the whole box", () => {
    // A URL or a hash has no spaces to break at; overflowing the box the user
    // drew would be worse than splitting it.
    expect(wrapText("abcdefghij", 4, monospace)).toEqual(["abcd", "efgh", "ij"]);
  });

  it("collapses runs of whitespace rather than emitting empty lines", () => {
    expect(wrapText("one    two", 20, monospace)).toEqual(["one two"]);
  });

  it("returns a single empty line for empty text", () => {
    expect(wrapText("", 20, monospace)).toEqual([""]);
  });

  it("never emits a line wider than the box, except an unbreakable glyph", () => {
    const text = "the quick brown fox jumps over the lazy dog";
    for (const line of wrapText(text, 12, monospace)) {
      expect(monospace(line)).toBeLessThanOrEqual(12);
    }
  });
});

import { describe, expect, it } from "vitest";
import {
  displayedSize,
  dragRect,
  fitFontSize,
  normaliseRotation,
  parseHexColor,
  placeOnPage,
  unplaceOnPage,
  type NormalisedRect,
  type PageBox,
  type PageRotation,
} from "@/lib/pdf/geometry";

const A4: Omit<PageBox, "rotation"> = { width: 595, height: 842 };
const ROTATIONS: PageRotation[] = [0, 90, 180, 270];

function close(a: number, b: number) {
  expect(Math.abs(a - b)).toBeLessThan(1e-9);
}

describe("normaliseRotation", () => {
  it("accepts the four canonical angles unchanged", () => {
    for (const angle of ROTATIONS) expect(normaliseRotation(angle)).toBe(angle);
  });

  it("wraps angles beyond a full turn", () => {
    expect(normaliseRotation(360)).toBe(0);
    expect(normaliseRotation(450)).toBe(90);
  });

  it("brings negative angles into range", () => {
    expect(normaliseRotation(-90)).toBe(270);
    expect(normaliseRotation(-180)).toBe(180);
  });

  it("snaps a slightly-off angle to the nearest quarter turn", () => {
    expect(normaliseRotation(89)).toBe(90);
  });
});

describe("displayedSize", () => {
  it("leaves the axes alone for an upright page", () => {
    expect(displayedSize({ ...A4, rotation: 0 })).toEqual({ width: 595, height: 842 });
    expect(displayedSize({ ...A4, rotation: 180 })).toEqual({ width: 595, height: 842 });
  });

  it("swaps them for a quarter turn", () => {
    expect(displayedSize({ ...A4, rotation: 90 })).toEqual({ width: 842, height: 595 });
    expect(displayedSize({ ...A4, rotation: 270 })).toEqual({ width: 842, height: 595 });
  });
});

describe("placeOnPage", () => {
  /*
   * The real contract: whatever the rotation, a box the user drew comes back
   * out of the inverse transform unchanged. This is what catches a sign error
   * that a hand-written expectation would happily enshrine.
   */
  it("round-trips through unplaceOnPage at every rotation", () => {
    const rects: NormalisedRect[] = [
      { x: 0, y: 0, width: 1, height: 1 },
      { x: 0.1, y: 0.2, width: 0.3, height: 0.05 },
      { x: 0.72, y: 0.88, width: 0.25, height: 0.1 },
    ];

    for (const rotation of ROTATIONS) {
      const page = { ...A4, rotation };
      for (const rect of rects) {
        const back = unplaceOnPage(placeOnPage(rect, page), page);
        close(back.x, rect.x);
        close(back.y, rect.y);
        close(back.width, rect.width);
        close(back.height, rect.height);
      }
    }
  });

  it("pre-rotates the object by the page's own rotation", () => {
    for (const rotation of ROTATIONS) {
      const placement = placeOnPage(
        { x: 0.1, y: 0.1, width: 0.2, height: 0.1 },
        { ...A4, rotation },
      );
      // Cancels the viewer's rotation, so the signature reads upright.
      expect(placement.rotate).toBe(rotation);
    }
  });

  it("keeps the object's own size independent of page rotation", () => {
    const upright = placeOnPage({ x: 0, y: 0, width: 0.5, height: 0.25 }, { ...A4, rotation: 0 });
    const turned = placeOnPage({ x: 0, y: 0, width: 0.5, height: 0.25 }, { ...A4, rotation: 90 });
    // On a quarter-turned page the displayed axes swap, so the same fraction
    // is a different number of points - but it is still measured along the
    // axis the user saw.
    expect(upright.width).toBeCloseTo(595 * 0.5);
    expect(turned.width).toBeCloseTo(842 * 0.5);
  });

  it("puts a top-left box at the top-left of an upright page", () => {
    const p = placeOnPage({ x: 0, y: 0, width: 0.2, height: 0.1 }, { ...A4, rotation: 0 });
    expect(p.x).toBeCloseTo(0);
    // Origin is bottom-left, so a box flush with the top sits one box-height
    // below the top edge.
    expect(p.y).toBeCloseTo(842 - 842 * 0.1);
  });

  it("stays inside the page for a box flush with the bottom-right corner", () => {
    for (const rotation of ROTATIONS) {
      const page = { ...A4, rotation };
      const p = placeOnPage({ x: 0.8, y: 0.9, width: 0.2, height: 0.1 }, page);
      // Every corner of the drawn object must land within the media box.
      for (const [cx, cy] of cornersOf(p)) {
        expect(cx).toBeGreaterThanOrEqual(-1e-9);
        expect(cy).toBeGreaterThanOrEqual(-1e-9);
        expect(cx).toBeLessThanOrEqual(page.width + 1e-9);
        expect(cy).toBeLessThanOrEqual(page.height + 1e-9);
      }
    }
  });
});

/** The four corners of a placement, after its own rotation is applied. */
function cornersOf(p: {
  x: number;
  y: number;
  width: number;
  height: number;
  rotate: number;
}): [number, number][] {
  const rad = (p.rotate * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  const local: [number, number][] = [
    [0, 0],
    [p.width, 0],
    [0, p.height],
    [p.width, p.height],
  ];
  return local.map(([lx, ly]) => [
    p.x + lx * cos - ly * sin,
    p.y + lx * sin + ly * cos,
  ]);
}

describe("parseHexColor", () => {
  it("reads six-digit hex", () => {
    expect(parseHexColor("#ffffff")).toEqual({ r: 1, g: 1, b: 1 });
    expect(parseHexColor("#000000")).toEqual({ r: 0, g: 0, b: 0 });
  });

  it("expands the three-digit form", () => {
    expect(parseHexColor("#f00")).toEqual({ r: 1, g: 0, b: 0 });
  });

  it("tolerates a missing hash and odd case", () => {
    expect(parseHexColor("00FF00")).toEqual({ r: 0, g: 1, b: 0 });
  });

  it("falls back to black rather than throwing on junk", () => {
    expect(parseHexColor("not a colour")).toEqual({ r: 0, g: 0, b: 0 });
  });
});

describe("fitFontSize", () => {
  // Stand-in metric: every glyph is half an em wide.
  const measure = (text: string, size: number) => text.length * size * 0.5;

  it("uses the box height when the text already fits", () => {
    expect(fitFontSize("ab", { width: 1000, height: 20 }, measure)).toBe(20);
  });

  it("shrinks until the text fits the width", () => {
    const size = fitFontSize("abcdefghij", { width: 50, height: 40 }, measure);
    expect(measure("abcdefghij", size)).toBeLessThanOrEqual(50);
    expect(size).toBeLessThan(40);
  });

  it("never returns a non-positive size, however narrow the box", () => {
    expect(fitFontSize("a long signature", { width: 0.01, height: 10 }, measure))
      .toBeGreaterThan(0);
  });

  it("respects the maximum", () => {
    expect(fitFontSize("a", { width: 10_000, height: 10_000 }, measure, 24)).toBe(24);
  });
});

describe("dragRect", () => {
  const start = { x: 0.2, y: 0.3, width: 0.4, height: 0.2 };

  /*
   * THE property that matters. A captured pointermove is delivered to the
   * resize handle and then bubbles to its parent, so the handler can run
   * twice for one event. An implementation that accumulates deltas gets the
   * second call wrong; one that computes from the gesture's start does not.
   */
  it("gives the same answer however many times it is called", () => {
    const delta = { x: 0.15, y: 0.1 };
    for (const mode of ["move", "resize"] as const) {
      for (const lock of [true, false]) {
        const once = dragRect(start, delta, mode, lock);
        const twice = dragRect(start, delta, mode, lock);
        expect(twice).toEqual(once);
      }
    }
  });

  it("moves by the delta", () => {
    const moved = dragRect(start, { x: 0.1, y: -0.1 }, "move", false);
    expect(moved.x).toBeCloseTo(0.3);
    expect(moved.y).toBeCloseTo(0.2);
    // Moving must never change the size.
    expect(moved.width).toBe(start.width);
    expect(moved.height).toBe(start.height);
  });

  it("never lets a move push the box off the page", () => {
    const far = dragRect(start, { x: 5, y: 5 }, "move", false);
    expect(far.x + far.width).toBeLessThanOrEqual(1);
    expect(far.y + far.height).toBeLessThanOrEqual(1);

    const negative = dragRect(start, { x: -5, y: -5 }, "move", false);
    expect(negative.x).toBe(0);
    expect(negative.y).toBe(0);
  });

  it("resizes freely when the aspect is not locked", () => {
    const bigger = dragRect(start, { x: 0.1, y: 0.05 }, "resize", false);
    expect(bigger.width).toBeCloseTo(0.5);
    expect(bigger.height).toBeCloseTo(0.25);
  });

  it("keeps the aspect ratio when locked, growing and shrinking", () => {
    const ratio = start.height / start.width;
    for (const dx of [0.3, 0.1, -0.2, -0.35]) {
      const resized = dragRect(start, { x: dx, y: 0 }, "resize", true);
      expect(resized.height / resized.width).toBeCloseTo(ratio, 5);
    }
  });

  it("ignores the vertical delta entirely when the aspect is locked", () => {
    const a = dragRect(start, { x: 0.2, y: 0 }, "resize", true);
    const b = dragRect(start, { x: 0.2, y: 0.9 }, "resize", true);
    expect(b).toEqual(a);
  });

  it("keeps a locked resize inside the page, still in proportion", () => {
    const ratio = start.height / start.width;
    const huge = dragRect({ x: 0.1, y: 0.8, width: 0.4, height: 0.2 }, { x: 5, y: 0 }, "resize", true);
    expect(huge.y + huge.height).toBeLessThanOrEqual(1 + 1e-9);
    expect(huge.height / huge.width).toBeCloseTo(ratio, 5);
  });

  it("refuses to shrink below the minimum", () => {
    const tiny = dragRect(start, { x: -10, y: -10 }, "resize", false);
    expect(tiny.width).toBeGreaterThanOrEqual(0.03);
    expect(tiny.height).toBeGreaterThanOrEqual(0.01);
  });

  it("leaves the origin alone while resizing", () => {
    const resized = dragRect(start, { x: 0.2, y: 0.2 }, "resize", false);
    expect(resized.x).toBe(start.x);
    expect(resized.y).toBe(start.y);
  });
});

import type { InkStroke, OverlayItem } from "@/types/pdf-edit";
import type { RunColours, TextRun } from "@/lib/pdf/text-runs";

/**
 * The editor's tool modes, and the factory for each kind of item.
 *
 * No React here on purpose: what a "rectangle" is, how big a new note starts
 * out and which modes are drawn by dragging are facts about the editor, not
 * about any one component, and three components need them.
 */

export type EditorMode =
  | "select"
  | "editText"
  | "text"
  | "link"
  | "note"
  | "stamp"
  | "highlight"
  | "rect"
  | "ellipse"
  | "draw"
  | "line";

/** Modes placed by dragging out a box, rather than by a single click. */
export const DRAG_MODES = new Set<EditorMode>([
  "link",
  "highlight",
  "rect",
  "ellipse",
  "line",
  "draw",
]);

/**
 * Modes that act on what is ALREADY on the page rather than adding to it.
 * They get their own pointer path: the click targets a text run, not a spot.
 */
export const PICK_MODES = new Set<EditorMode>(["editText"]);

/** Modes that drop a default-sized item where you click. */
export const CLICK_MODES = new Set<EditorMode>(["text", "note", "stamp"]);

export type Palette = {
  color: string;
  fill: string | null;
  lineWidth: number;
  fontSize: number;
};

export const DEFAULT_PALETTE: Palette = {
  color: "#dc2626",
  fill: null,
  lineWidth: 2,
  fontSize: 14,
};

/** Preset colours. Deliberately short - a wall of swatches helps nobody. */
export const SWATCHES = [
  "#0f172a",
  "#dc2626",
  "#ea580c",
  "#ca8a04",
  "#16a34a",
  "#2563eb",
  "#7c3aed",
  "#ffffff",
] as const;

export const HIGHLIGHT_SWATCHES = [
  "#fde047",
  "#86efac",
  "#7dd3fc",
  "#f9a8d4",
  "#fdba74",
] as const;

export function newId(): string {
  return `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/* A new item's default size, as a fraction of the page. */
const TEXT_SIZE = { width: 0.3, height: 0.035 };
const NOTE_SIZE = { width: 0.28, height: 0.12 };
const STAMP_SIZE = { width: 0.26, height: 0.07 };

type Point = { x: number; y: number };

/**
 * The item a single click creates.
 *
 * Placed with the click at its TOP-LEFT rather than its centre, which is what
 * people expect from a text cursor, and clamped so an item dropped near the
 * right edge is not born half off the page.
 */
export function itemFromClick(
  mode: "text" | "note" | "stamp",
  at: Point,
  page: number,
  palette: Palette,
  text: string,
): OverlayItem {
  const size = mode === "text" ? TEXT_SIZE : mode === "note" ? NOTE_SIZE : STAMP_SIZE;
  const box = {
    id: newId(),
    page,
    x: clamp(at.x, 0, 1 - size.width),
    y: clamp(at.y, 0, 1 - size.height),
    ...size,
  };

  if (mode === "text") {
    return {
      ...box,
      kind: "text",
      text,
      size: palette.fontSize,
      color: palette.color,
      align: "left",
    };
  }

  return {
    ...box,
    kind: "note",
    variant: mode === "stamp" ? "stamp" : "note",
    text,
    size: mode === "stamp" ? 16 : palette.fontSize,
    color: palette.color,
    background: mode === "stamp" ? palette.color : "#fef9c3",
  };
}

/** The item a rubber-band drag creates, once the pointer comes up. */
export function itemFromDrag(
  mode: "highlight" | "rect" | "ellipse" | "link",
  rect: { x: number; y: number; width: number; height: number },
  page: number,
  palette: Palette,
): OverlayItem {
  const box = { id: newId(), page, ...rect };

  if (mode === "highlight") {
    return { ...box, kind: "highlight", color: palette.color, opacity: 0.35 };
  }

  if (mode === "link") {
    // Born with no address. The inspector asks for one the moment it is
    // selected, which it is, because creating an item selects it.
    return { ...box, kind: "link", url: "", color: "#2563eb", underline: true };
  }

  return {
    ...box,
    kind: "shape",
    shape: mode === "ellipse" ? "ellipse" : "rect",
    color: palette.color,
    fill: palette.fill,
    lineWidth: palette.lineWidth,
    opacity: 1,
  };
}

/**
 * The ink item for a set of strokes given in PAGE coordinates.
 *
 * The strokes are re-expressed relative to their own bounding box, which is
 * what lets a scribble be dragged and resized by exactly the same code as a
 * signature. A perfectly straight horizontal line has a zero-height box, so
 * the box is padded to at least the stroke's own width - otherwise dividing
 * by it produces NaN and the line disappears.
 */
export function itemFromStrokes(
  strokes: InkStroke[],
  page: number,
  palette: Palette,
): OverlayItem | null {
  const points = strokes.flat();
  if (points.length === 0) return null;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const width = Math.max(maxX - minX, 0.004);
  const height = Math.max(maxY - minY, 0.004);

  return {
    id: newId(),
    page,
    kind: "ink",
    x: minX,
    y: minY,
    width,
    height,
    color: palette.color,
    lineWidth: palette.lineWidth,
    opacity: 1,
    strokes: strokes
      .filter((stroke) => stroke.length > 0)
      .map((stroke) =>
        stroke.map((point) => ({
          x: (point.x - minX) / width,
          y: (point.y - minY) / height,
        })),
      ),
  };
}

/** A placed signature or uploaded picture, at its true aspect ratio. */
export function itemFromImage(
  data: Uint8Array,
  natural: { width: number; height: number },
  page: number,
  pageAspect: number,
  at: Point = { x: 0.12, y: 0.7 },
): OverlayItem {
  const width = 0.3;
  const height = clamp(
    width * pageAspect * (natural.height / Math.max(natural.width, 1)),
    0.01,
    0.9,
  );

  return {
    id: newId(),
    page,
    kind: "image",
    data,
    x: clamp(at.x, 0, 1 - width),
    y: clamp(at.y, 0, 1 - height),
    width,
    height,
  };
}

/** Does this item keep its shape when resized? */
export function locksAspect(item: OverlayItem): boolean {
  return item.kind === "image";
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Turn one of the document's own lines into an editable replacement.
 *
 * The box is padded very slightly outwards. A patch drawn to the run's exact
 * reported bounds leaves a hairline of the original glyphs showing along the
 * edges - anti-aliasing puts ink a fraction of a point outside the box
 * pdf.js reports - and a visible ghost of the old word is the one failure
 * mode that makes the whole feature look broken.
 */
export function itemFromRun(
  run: TextRun,
  colours: RunColours,
  page: number,
): OverlayItem {
  const padX = run.height * 0.08;
  const padY = run.height * 0.06;

  const x = Math.max(0, run.x - padX);
  const y = Math.max(0, run.y - padY);
  const width = Math.min(1 - x, run.width + padX * 2);
  const height = Math.min(1 - y, run.height + padY * 2);

  return {
    id: newId(),
    page,
    kind: "replace",
    x,
    y,
    width,
    height,
    text: run.text,
    original: run.text,
    size: run.size,
    font: run.font,
    bold: run.bold,
    italic: run.italic,
    color: colours.text,
    background: colours.background,
    // The baseline was measured against the ORIGINAL box, so growing the box
    // by the padding moves it proportionally.
    baseline: height > 0 ? (run.y + run.height * run.baseline - y) / height : run.baseline,
  };
}

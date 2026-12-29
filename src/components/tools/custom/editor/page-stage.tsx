"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { unrotatePoint, type PageRotation } from "@/lib/pdf/geometry";
import { sampleColours, type RunColours, type TextRun } from "@/lib/pdf/text-runs";
import type { InkStroke, OverlayItem } from "@/types/pdf-edit";
import { PlacedItem, type ItemGesture } from "./placed-item";
import {
  CLICK_MODES,
  DRAG_MODES,
  itemFromClick,
  itemFromDrag,
  itemFromRun,
  itemFromStrokes,
  type EditorMode,
  type Palette,
} from "./model";
import type { ResolvedPage } from "./resolve-page";

/**
 * The page under the cursor: the rendered canvas, the annotations on top of
 * it, and the gestures that create new ones.
 *
 * Two boxes, nested:
 *
 *   OUTER  the page as DISPLAYED, already rotated. Pointer positions are
 *          measured against this, because it is what the user is looking at.
 *   INNER  the page in its OWN orientation, CSS-rotated into the outer. Items
 *          are its children and positioned in percentages, so they turn with
 *          the page for free and their stored coordinates never change.
 *
 * `unrotatePoint` is the bridge. Without it, rotating a page and then
 * dragging a signature moves it sideways - a bug that only appears after
 * someone presses rotate.
 */

export function PageStage({
  page,
  sourcePage,
  rotation,
  zoom,
  mode,
  palette,
  items,
  selectedId,
  disabled,
  newTextLabel,
  stampText,
  removeLabel,
  editTextLabel,
  noTextLayerLabel,
  onSelect,
  onCreate,
  gestureFor,
  onRemove,
}: {
  /** Which document and page to draw, already resolved. */
  page: ResolvedPage | null;
  /** Index in the editor's SOURCE list - the key annotations are held by. */
  sourcePage: number;
  rotation: PageRotation;
  zoom: number;
  mode: EditorMode;
  palette: Palette;
  items: OverlayItem[];
  selectedId: string | null;
  disabled: boolean;
  newTextLabel: string;
  /** Translated wording for a rubber stamp, e.g. "APPROVED". */
  stampText: string;
  removeLabel: string;
  /** Prompt shown over a pickable line of the document's own text. */
  editTextLabel: string;
  /** Shown when the page carries no text layer at all - a scan. */
  noTextLayerLabel: string;
  onSelect: (id: string | null) => void;
  onCreate: (item: OverlayItem) => void;
  gestureFor: (id: string) => ItemGesture;
  onRemove: (id: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const outerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [available, setAvailable] = useState(0);
  /** A rubber band, or a freehand stroke, in page-natural coordinates. */
  const [band, setBand] = useState<{ from: Point; to: Point } | null>(null);
  const [stroke, setStroke] = useState<InkStroke | null>(null);
  const [painted, setPainted] = useState<string | null>(null);
  /*
   * The document's own text, tagged with the page it was read from and
   * DERIVED by comparing that tag - never reset at the top of an effect,
   * which would cost a cascading render and show page 3's lines over page 4
   * for a frame.
   */
  const [scanned, setScanned] = useState<{ page: number; runs: TextRun[] } | null>(
    null,
  );
  /*
   * A blank sheet has no text layer to read, so it reports "none found"
   * without a scan. DERIVED rather than written into `scanned` from an
   * effect: a synchronous setState in an effect costs a cascading render,
   * and this is a fact about the page, not a result to remember.
   */
  const scannedRuns = scanned?.page === sourcePage ? scanned.runs : null;

  const size = page?.size;
  const renderable = page?.kind === "render" ? page : null;

  // Measure the column rather than guessing: the editor sits in a responsive
  // grid and is the full width of a phone.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? 0;
      if (width > 0) setAvailable(width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const quarter = rotation % 180 !== 0;
  const displayedWidth = available > 0 ? available * zoom : 0;
  const naturalAspect = size ? size.width / size.height : 1;
  const displayedAspect = quarter ? 1 / naturalAspect : naturalAspect;
  const displayedHeight = displayedWidth / displayedAspect;

  const naturalWidth = quarter ? displayedHeight : displayedWidth;
  const naturalHeight = quarter ? displayedWidth : displayedHeight;
  /** CSS pixels per PDF point, for previewing text and stroke widths. */
  const scale = size && size.width > 0 ? naturalWidth / size.width : 1;

  // `painted` is a key rather than a boolean so the spinner is up for exactly
  // as long as the canvas is stale, with no setState at the top of an effect.
  const key = `${sourcePage}:${Math.round(naturalWidth)}`;
  // A blank sheet is never "still rendering": there is nothing to raster.
  const rendering = renderable !== null && painted !== key;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || naturalWidth <= 0 || !renderable) return;

    let cancelled = false;
    void renderable.source.render(renderable.page, canvas, naturalWidth).then(() => {
      if (!cancelled) setPainted(`${sourcePage}:${Math.round(naturalWidth)}`);
    });
    return () => {
      cancelled = true;
    };
  }, [renderable, sourcePage, naturalWidth]);

  /*
   * Read the text layer lazily: only once the user asks to edit text, and
   * only for the page they are looking at. A 300-page report would otherwise
   * parse every page's text on open, for a feature most visitors never touch.
   */
  useEffect(() => {
    if (mode !== "editText" || !renderable) return;
    if (scanned?.page === sourcePage) return;

    let cancelled = false;
    void renderable.source.textRuns(renderable.page).then((found) => {
      if (!cancelled) setScanned({ page: sourcePage, runs: found });
    });
    return () => {
      cancelled = true;
    };
  }, [mode, renderable, sourcePage, scanned]);

  /**
   * The ink and paper colours behind one run, read off the rendered canvas.
   *
   * `getTextContent` reports no colour - it is an extraction API - so the
   * only place the information exists is the pixels pdf.js just painted.
   */
  function coloursFor(run: TextRun): RunColours {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d", { willReadFrequently: true });
    if (!canvas || !context) return { text: "#000000", background: "#ffffff" };

    const left = Math.max(0, Math.floor(run.x * canvas.width));
    const top = Math.max(0, Math.floor(run.y * canvas.height));
    const width = Math.min(canvas.width - left, Math.ceil(run.width * canvas.width));
    const height = Math.min(canvas.height - top, Math.ceil(run.height * canvas.height));
    if (width < 1 || height < 1) return { text: "#000000", background: "#ffffff" };

    try {
      return sampleColours(context.getImageData(left, top, width, height).data);
    } catch {
      // A tainted canvas should cost the colours, not the feature.
      return { text: "#000000", background: "#ffffff" };
    }
  }

  function pickRun(run: TextRun) {
    onCreate(itemFromRun(run, coloursFor(run), sourcePage));
  }

  /** Pointer position as a fraction of the page, in its OWN orientation. */
  function pageAt(event: React.PointerEvent): Point | null {
    const rect = outerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const u = (event.clientX - rect.left) / rect.width;
    const v = (event.clientY - rect.top) / rect.height;
    return unrotatePoint(clamp01(u), clamp01(v), rotation);
  }

  function onPointerDown(event: React.PointerEvent) {
    if (disabled) return;
    const at = pageAt(event);
    if (!at) return;

    if (mode === "select" || mode === "editText") {
      // A click on blank page deselects; a click on an item, or on one of the
      // text-layer targets, never reaches here because those stop the event.
      onSelect(null);
      return;
    }

    if (CLICK_MODES.has(mode)) {
      onCreate(
        itemFromClick(
          mode as "text" | "note" | "stamp",
          at,
          sourcePage,
          palette,
          mode === "stamp" ? stampText : newTextLabel,
        ),
      );
      return;
    }

    if (!DRAG_MODES.has(mode)) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    if (mode === "draw") setStroke([at]);
    else setBand({ from: at, to: at });
  }

  function onPointerMove(event: React.PointerEvent) {
    if (disabled) return;
    const at = pageAt(event);
    if (!at) return;

    if (stroke) {
      // Drop points that moved less than a pixel: a 60 Hz pointer over a
      // slow stroke produces hundreds of collinear points, and every one of
      // them becomes a line segment in the exported PDF.
      const last = stroke.at(-1);
      if (last && Math.hypot(at.x - last.x, at.y - last.y) * naturalWidth < 1.5) return;
      setStroke([...stroke, at]);
      return;
    }
    if (band) setBand({ from: band.from, to: at });
  }

  function onPointerUp() {
    if (stroke) {
      const item = itemFromStrokes([stroke], sourcePage, palette);
      setStroke(null);
      if (stroke.length > 1 && item) onCreate(item);
      return;
    }

    if (!band) return;
    const rect = rectOf(band);
    setBand(null);

    if (mode === "line") {
      // A line is ink with two points, so it drags, resizes and exports
      // through exactly the same path as a scribble.
      const line = itemFromStrokes(
        [lineStroke(band)],
        sourcePage,
        palette,
      );
      if (line && rect.width + rect.height > 0.01) onCreate(line);
      return;
    }

    if (rect.width < 0.01 || rect.height < 0.005) return;
    if (
      mode === "highlight" ||
      mode === "rect" ||
      mode === "ellipse" ||
      mode === "link"
    ) {
      onCreate(itemFromDrag(mode, rect, sourcePage, palette));
    }
  }

  /* The live stroke, or the straight line being dragged out. */
  /* `[]` for a page with nothing to read; `null` while a scan is running. */
  const runs = renderable ? scannedRuns : [];

  const preview: InkStroke | null =
    stroke && stroke.length > 1
      ? stroke
      : band && mode === "line"
        ? lineStroke(band)
        : null;



  return (
    <div ref={containerRef} className="w-full">
      <div className="flex justify-center overflow-auto">
        <div
          ref={outerRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          style={{
            width: displayedWidth || undefined,
            height: displayedHeight || undefined,
          }}
          className={cn(
            "relative shrink-0 touch-none rounded-lg bg-white shadow-card ring-1 ring-slate-200",
            mode === "select" ? "cursor-default" : "cursor-crosshair",
          )}
        >
          <div
            style={{
              width: naturalWidth || undefined,
              height: naturalHeight || undefined,
              transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
            }}
            className="absolute left-1/2 top-1/2 origin-center"
          >
            <canvas ref={canvasRef} className="block size-full" />

            {items.map((item) => (
              <PlacedItem
                key={item.id}
                item={item}
                selected={selectedId === item.id}
                disabled={disabled}
                surface={outerRef}
                rotation={rotation}
                scale={scale}
                gesture={gestureFor(item.id)}
                onSelect={() => onSelect(item.id)}
                onRemove={() => onRemove(item.id)}
                removeLabel={removeLabel}
              />
            ))}

            {mode === "editText" && runs
              ? runs.map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    title={editTextLabel}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => pickRun(run)}
                    style={{
                      left: `${run.x * 100}%`,
                      top: `${run.y * 100}%`,
                      width: `${run.width * 100}%`,
                      height: `${run.height * 100}%`,
                    }}
                    className="absolute cursor-text rounded-sm bg-brand-500/10 outline outline-1 outline-brand-400/50 transition-colors hover:bg-brand-500/25 hover:outline-brand-500"
                  >
                    <span className="sr-only">{`${editTextLabel}: ${run.text}`}</span>
                  </button>
                ))
              : null}

            {band && mode !== "line" ? (
              <div
                style={{
                  left: `${rectOf(band).x * 100}%`,
                  top: `${rectOf(band).y * 100}%`,
                  width: `${rectOf(band).width * 100}%`,
                  height: `${rectOf(band).height * 100}%`,
                  borderColor: palette.color,
                }}
                className={cn(
                  "pointer-events-none absolute border-2 border-dashed",
                  mode === "ellipse" && "rounded-[50%]",
                )}
              />
            ) : null}

            {preview ? (
              <svg
                className="pointer-events-none absolute inset-0 size-full"
                viewBox="0 0 1 1"
                preserveAspectRatio="none"
                aria-hidden
              >
                <polyline
                  points={preview
                    .map((point) => `${point.x},${point.y}`)
                    .join(" ")}
                  fill="none"
                  stroke={palette.color}
                  strokeWidth={Math.max(1, palette.lineWidth * scale)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            ) : null}
          </div>

          {mode === "editText" && runs?.length === 0 ? (
            <p className="pointer-events-none absolute inset-x-4 top-4 rounded-xl bg-slate-900/80 px-3 py-2 text-center text-xs font-semibold text-white">
              {noTextLayerLabel}
            </p>
          ) : null}

          {rendering ? (
            <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-white/70">
              <Loader2 className="size-6 animate-spin text-brand-600" aria-hidden />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

type Point = { x: number; y: number };

function rectOf(band: { from: Point; to: Point }) {
  return {
    x: Math.min(band.from.x, band.to.x),
    y: Math.min(band.from.y, band.to.y),
    width: Math.abs(band.to.x - band.from.x),
    height: Math.abs(band.to.y - band.from.y),
  };
}

function lineStroke(band: { from: Point; to: Point }): InkStroke {
  return [band.from, band.to];
}

function clamp01(value: number) {
  return Math.min(Math.max(value, 0), 1);
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Loader2,
  PenLine,
  Trash2,
  Type,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useDynamicTranslations } from "@/i18n/dynamic";
import { cn } from "@/lib/utils";
import { dragRect } from "@/lib/pdf/geometry";
import type { OverlayItem } from "@/types/pdf-edit";
import { SignaturePad, type SignatureBitmap } from "./signature-pad";
import type { CustomPanelProps } from "./index";

/**
 * Place signatures, text and dates on a page, by eye.
 *
 * The page is rendered with pdf.js on the main thread and the items are plain
 * absolutely-positioned divs on top of it. Geometry is stored normalised to
 * the rendered page box (0..1, origin top-left), never in pixels: the user may
 * be on a phone or a 4K monitor, and `placeOnPage` in the worker converts to
 * PDF points. That is also why resizing the window cannot move a placement.
 */

const DEFAULT_TEXT_HEIGHT = 0.035;
/** Smallest a placed item may be, as a fraction of the page. */
const MIN_HEIGHT = 0.01;

/**
 * `Omit` collapses a union into its common members, which would lose `data`
 * and `text`. Distributing over the members keeps each variant intact.
 */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;

type NewOverlayItem = DistributiveOmit<OverlayItem, "id" | "page">;

export function PdfSignPanel({ file, options, disabled, setOption }: CustomPanelProps) {
  const t = useDynamicTranslations();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);

  const [pageIndex, setPageIndex] = useState(0);
  const [pageCount, setPageCount] = useState(0);
  /*
   * Which page is actually on the canvas. `rendering` is DERIVED from it
   * rather than toggled at the top of the effect: a synchronous setState
   * inside an effect causes a cascading render, and deriving it also means
   * the spinner is up for exactly as long as the canvas is stale.
   */
  const [renderedPage, setRenderedPage] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rendering = renderedPage !== pageIndex;
  const [signature, setSignature] = useState<SignatureBitmap | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const items = (options.items ?? []) as OverlayItem[];

  const setItems = useCallback(
    (next: OverlayItem[]) => setOption("items", next),
    [setOption],
  );

  // Render the current page. Re-runs on page change; pdf.js is loaded once and
  // the document kept alive for the panel's lifetime.
  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | undefined;

    void (async () => {
      try {
        const [{ loadPdfJs, PDF_DOCUMENT_OPTIONS }, buffer] = await Promise.all([
          import("@/lib/pdf/worker"),
          file.arrayBuffer(),
        ]);
        const pdfjs = await loadPdfJs();
        // `getDocument` detaches the buffer it is handed, and this effect may
        // run again for the next page, so give it a copy.
        const task = pdfjs.getDocument({
          ...PDF_DOCUMENT_OPTIONS,
          data: new Uint8Array(buffer.slice(0)),
        });
        destroy = () => void task.destroy();
        const doc = await task.promise;
        if (cancelled) return;
        setPageCount(doc.numPages);

        const page = await doc.getPage(Math.min(pageIndex + 1, doc.numPages));
        if (cancelled) return;

        const canvas = canvasRef.current;
        if (!canvas) return;
        // Render at up to 2x for a crisp preview without unbounded memory.
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const base = page.getViewport({ scale: 1 });
        const width = canvas.parentElement?.clientWidth ?? 700;
        const viewport = page.getViewport({ scale: (width / base.width) * ratio });

        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
        const context = canvas.getContext("2d");
        if (!context) return;
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        if (!cancelled) setRenderedPage(pageIndex);
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "errors.pdfUnreadable");
      }
    })();

    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [file, pageIndex]);

  function add(item: NewOverlayItem) {
    const id = `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setItems([...items, { ...item, id, page: pageIndex } as OverlayItem]);
    setSelected(id);
  }

  function addSignature() {
    if (!signature) return;

    /*
     * Place it at its TRUE aspect ratio.
     *
     * The box is a fraction of the page, but the page is not square, so a
     * width of 0.3 and a height of 0.3 are different numbers of points.
     * Converting through the rendered canvas's own dimensions is what makes
     * the signature come out the shape it was drawn, at any page size.
     */
    const canvas = canvasRef.current;
    const width = 0.3;
    const pageAspect =
      canvas && canvas.height > 0 ? canvas.width / canvas.height : 1;
    const height = clampUnit(
      width * pageAspect * (signature.height / signature.width),
    );

    add({ kind: "image", data: signature.data, x: 0.12, y: 0.75, width, height });
  }

  function addText(text: string) {
    add({
      kind: "text",
      text,
      size: 14,
      color: "#0f172a",
      x: 0.12,
      y: 0.6,
      width: 0.3,
      height: DEFAULT_TEXT_HEIGHT,
    });
  }

  function update(id: string, patch: Partial<OverlayItem>) {
    setItems(
      items.map((item) => (item.id === id ? ({ ...item, ...patch } as OverlayItem) : item)),
    );
  }

  function remove(id: string) {
    setItems(items.filter((item) => item.id !== id));
    if (selected === id) setSelected(null);
  }

  const onPage = items.filter((item) => item.page === pageIndex);

  if (error) return <Alert tone="error">{t(error)}</Alert>;

  return (
    <div className="flex flex-col gap-5">
      <Alert tone="info">{t("warnings.visualSignatureOnly")}</Alert>

      <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
        {/* ---- page + placed items ---------------------------------- */}
        <div className="flex flex-col gap-3">
          <div
            ref={surfaceRef}
            className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card"
          >
            <canvas ref={canvasRef} className="block w-full" />
            {rendering ? (
              <div className="absolute inset-0 flex items-center justify-center bg-white/70">
                <Loader2 className="size-6 animate-spin text-brand-600" aria-hidden />
              </div>
            ) : null}

            {onPage.map((item) => (
              <PlacedItem
                key={item.id}
                item={item}
                selected={selected === item.id}
                disabled={disabled}
                surface={surfaceRef}
                onSelect={() => setSelected(item.id)}
                onChange={(patch) => update(item.id, patch)}
                onRemove={() => remove(item.id)}
                removeLabel={t("common.remove")}
              />
            ))}
          </div>

          <div className="flex items-center justify-center gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={pageIndex === 0}
              onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft className="size-4" aria-hidden />
              {t("common.previous")}
            </Button>
            <span className="text-sm font-semibold text-slate-600">
              {t("common.pageOf", { current: pageIndex + 1, total: pageCount || 1 })}
            </span>
            <Button
              type="button"
              variant="secondary"
              disabled={pageCount === 0 || pageIndex >= pageCount - 1}
              onClick={() => setPageIndex((p) => p + 1)}
            >
              {t("common.next")}
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>
        </div>

        {/* ---- tools ------------------------------------------------ */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {t("common.drawSignature")}
            </h3>
            <SignaturePad onChange={setSignature} disabled={disabled} />
            <Button type="button" disabled={disabled || !signature} onClick={addSignature}>
              <PenLine className="size-4" aria-hidden />
              {t("common.placeSignature")}
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {t("common.addOther")}
            </h3>
            <Button
              type="button"
              variant="secondary"
              disabled={disabled}
              onClick={() => addText(t("common.textPlaceholder"))}
            >
              <Type className="size-4" aria-hidden />
              {t("common.addText")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={disabled}
              onClick={() => addText(new Date().toLocaleDateString())}
            >
              <CalendarDays className="size-4" aria-hidden />
              {t("common.addDate")}
            </Button>
          </div>

          {selected !== null ? (
            <SelectedEditor
              item={items.find((i) => i.id === selected)}
              disabled={disabled}
              onChange={(patch) => update(selected, patch)}
              label={t("common.text")}
              sizeLabel={t("common.fontSize")}
            />
          ) : null}

          <p className="text-xs text-slate-500">
            {items.length === 0
              ? t("common.nothingPlaced")
              : t("common.itemsPlaced", { count: items.length })}
          </p>
        </div>
      </div>
    </div>
  );
}

/** Text-specific controls for whichever item is selected. */
function SelectedEditor({
  item,
  disabled,
  onChange,
  label,
  sizeLabel,
}: {
  item: OverlayItem | undefined;
  disabled: boolean;
  onChange: (patch: Partial<OverlayItem>) => void;
  label: string;
  sizeLabel: string;
}) {
  if (!item || item.kind !== "text") return null;

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-3">
      <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
        <input
          type="text"
          disabled={disabled}
          value={item.text}
          onChange={(e) => onChange({ text: e.target.value })}
          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-900 outline-none focus:border-brand-300"
        />
      </label>
      <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {sizeLabel}
        <input
          type="range"
          min={6}
          max={48}
          step={1}
          disabled={disabled}
          value={item.size}
          onChange={(e) => onChange({ size: Number(e.target.value) })}
          className="mt-1 w-full accent-brand-600"
        />
      </label>
    </div>
  );
}

/**
 * One draggable, resizable box over the page.
 *
 * Movement is computed against the SURFACE's bounding rect and stored
 * normalised, so the same placement survives a zoom, a resize or a different
 * device entirely.
 */
function PlacedItem({
  item,
  selected,
  disabled,
  surface,
  onSelect,
  onChange,
  onRemove,
  removeLabel,
}: {
  item: OverlayItem;
  selected: boolean;
  disabled: boolean;
  surface: React.RefObject<HTMLDivElement | null>;
  onSelect: () => void;
  onChange: (patch: Partial<OverlayItem>) => void;
  onRemove: () => void;
  removeLabel: string;
}) {
  /*
   * The drag SNAPSHOT: where the pointer and the box were when the drag
   * started. Every move recomputes the box absolutely from this, instead of
   * accumulating deltas into the live item.
   *
   * That is not a style preference. With pointer capture on the resize
   * handle, each pointermove is delivered to the handle AND bubbles to this
   * element, so `move` runs twice per event. With incremental deltas the
   * second call saw a stale `item` and a zero delta, and wrote the original
   * size straight back - the handle looked dead. Computing from the snapshot
   * makes repeat calls idempotent, so it cannot happen again however the
   * handlers are wired.
   */
  const drag = useRef<{
    mode: "move" | "resize";
    pointerX: number;
    pointerY: number;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  /*
   * The object URL is written straight onto the <img>, not held in state:
   * there is nothing to re-render when it changes, and keeping it in state
   * would mean a synchronous setState inside an effect. Revoked on cleanup,
   * so a signature dragged around for a while does not leak a blob per move.
   */
  useEffect(() => {
    if (item.kind !== "image") return;
    const image = imageRef.current;
    if (!image) return;
    const url = URL.createObjectURL(new Blob([item.data as BlobPart], { type: "image/png" }));
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [item]);

  /*
   * Two concrete handlers rather than one `begin(mode)` factory: calling the
   * factory in JSX would run it during render, and it touches a ref.
   */
  function beginDrag(mode: "move" | "resize", event: React.PointerEvent) {
    if (disabled) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      mode,
      pointerX: event.clientX,
      pointerY: event.clientY,
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
    };
  }

  const beginMove = (event: React.PointerEvent) => beginDrag("move", event);
  const beginResize = (event: React.PointerEvent) => beginDrag("resize", event);

  function move(event: React.PointerEvent) {
    const start = drag.current;
    const rect = surface.current?.getBoundingClientRect();
    if (!start || !rect || rect.width === 0 || rect.height === 0) return;

    // The maths lives in `dragRect`, which is pure and unit-tested; this only
    // turns pointer pixels into a normalised delta.
    onChange(
      dragRect(
        start,
        {
          x: (event.clientX - start.pointerX) / rect.width,
          y: (event.clientY - start.pointerY) / rect.height,
        },
        start.mode,
        item.kind === "image",
      ),
    );
  }

  function end() {
    drag.current = null;
  }

  return (
    <div
      role="group"
      style={{
        left: `${item.x * 100}%`,
        top: `${item.y * 100}%`,
        width: `${item.width * 100}%`,
        height: `${item.height * 100}%`,
      }}
      className={cn(
        "absolute touch-none select-none",
        selected ? "ring-2 ring-brand-500" : "ring-1 ring-brand-300/70",
        disabled ? "" : "cursor-move",
      )}
      onPointerDown={beginMove}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {item.kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element -- a blob URL for a canvas bitmap, with no intrinsic size for next/image to optimise.
        <img ref={imageRef} alt="" className="size-full object-contain" draggable={false} />
      ) : (
        <span
          className="flex size-full items-center overflow-hidden whitespace-pre"
          style={{ color: item.color, fontSize: `${item.size}px`, lineHeight: 1 }}
        >
          {item.text}
        </span>
      )}

      {selected && !disabled ? (
        <>
          <button
            type="button"
            aria-label={removeLabel}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onRemove}
            className="absolute -right-2.5 -top-2.5 flex size-5 items-center justify-center rounded-full bg-rose-600 text-white shadow"
          >
            <Trash2 className="size-3" aria-hidden />
          </button>
          {/* Only STARTS the drag. The move and up handlers live solely on
              the parent, which the captured events bubble to - two sets would
              run the handler twice per event. The hit area is deliberately
              larger than the dot so it can be grabbed with a finger. */}
          <span
            onPointerDown={beginResize}
            aria-hidden
            className="absolute -bottom-3 -right-3 flex size-6 cursor-se-resize items-center justify-center"
          >
            <span className="size-3.5 rounded-full border-2 border-white bg-brand-600 shadow" />
          </span>
        </>
      ) : null}
    </div>
  );
}

/** Keep a normalised dimension inside the page. */
function clampUnit(value: number) {
  return Math.min(Math.max(value, MIN_HEIGHT), 0.9);
}


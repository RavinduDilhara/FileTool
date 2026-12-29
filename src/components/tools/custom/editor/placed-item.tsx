"use client";

import { useEffect, useRef, type RefObject } from "react";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { dragRect, unrotateDelta, type PageRotation } from "@/lib/pdf/geometry";
import type { OverlayItem } from "@/types/pdf-edit";
import { locksAspect } from "./model";

/**
 * One placed annotation: its preview, and the drag and resize gestures.
 *
 * Geometry is stored normalised to the page (0..1, origin top-left, in the
 * page's OWN orientation), never in pixels and never in the rotated preview's
 * frame. That is what makes a placement survive a zoom, a window resize, a
 * different device and a rotation - and it is why `unrotateDelta` sits
 * between the pointer and `dragRect`.
 */

export type ItemGesture = {
  /** Called once when a drag starts, so undo can snapshot the state before. */
  onBegin: () => void;
  /** Called on every pointer move. Not undoable on its own. */
  onChange: (patch: Partial<OverlayItem>) => void;
  /** Called once when the pointer comes up. */
  onEnd: () => void;
};

export function PlacedItem({
  item,
  selected,
  disabled,
  surface,
  rotation,
  scale,
  gesture,
  onSelect,
  onRemove,
  removeLabel,
}: {
  item: OverlayItem;
  selected: boolean;
  disabled: boolean;
  /** The rotated preview box. Deltas are measured against this. */
  surface: RefObject<HTMLDivElement | null>;
  rotation: PageRotation;
  /** CSS pixels per PDF point, so text and strokes preview at true size. */
  scale: number;
  gesture: ItemGesture;
  onSelect: () => void;
  onRemove: () => void;
  removeLabel: string;
}) {
  /*
   * The drag SNAPSHOT: where the pointer and the box were when the gesture
   * started. Every move recomputes the box ABSOLUTELY from this rather than
   * accumulating deltas into the live item.
   *
   * Not a style preference. With pointer capture on the resize handle, each
   * pointermove is delivered to the handle AND bubbles to this element, so
   * the handler runs twice per event. With incremental deltas the second call
   * saw a stale box and a zero delta and wrote the original size straight
   * back - the handle looked dead. Computing from a snapshot makes repeated
   * calls idempotent, however the handlers are later rewired.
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

  function beginDrag(mode: "move" | "resize", event: React.PointerEvent) {
    if (disabled) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.onBegin();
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

    // Screen pixels -> the page's own axes -> a normalised delta. All the
    // arithmetic is in `geometry.ts`, where it is unit-tested.
    const delta = unrotateDelta(
      { x: event.clientX - start.pointerX, y: event.clientY - start.pointerY },
      rotation,
      { width: rect.width, height: rect.height },
    );

    gesture.onChange(dragRect(start, delta, start.mode, locksAspect(item)));
  }

  function end() {
    if (!drag.current) return;
    drag.current = null;
    gesture.onEnd();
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
        selected
          ? "outline outline-2 outline-offset-1 outline-brand-500"
          : "outline outline-1 outline-offset-1 outline-transparent hover:outline-brand-300",
        disabled ? "" : "cursor-move",
      )}
      onPointerDown={beginMove}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <ItemView item={item} scale={scale} />

      {selected && !disabled ? (
        <>
          <button
            type="button"
            aria-label={removeLabel}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={onRemove}
            className="absolute -right-2.5 -top-2.5 flex size-5 items-center justify-center rounded-full bg-rose-600 text-white shadow"
          >
            <Trash2 className="size-3" aria-hidden />
          </button>
          {/* Only STARTS the drag. Move and up live solely on the parent,
              which the captured events bubble to; two sets would run the
              handler twice per event. The hit area is deliberately larger
              than the dot so it can be grabbed with a finger. */}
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

/**
 * What an item looks like on screen.
 *
 * A deliberate approximation of what `overlay.ts` will draw: close enough to
 * place by eye, and it cannot be exact because the browser is not laying out
 * Helvetica with pdf-lib's metrics. Anything that has to be precise - where
 * the box lands, how the stroke scales - comes from the same normalised
 * numbers both sides use.
 */
export function ItemView({ item, scale }: { item: OverlayItem; scale: number }) {
  switch (item.kind) {
    case "image":
      return <ImageView data={item.data} />;

    case "text":
      return (
        <span
          className="flex size-full items-center overflow-hidden whitespace-pre"
          style={{
            color: item.color,
            fontSize: `${item.size * scale}px`,
            lineHeight: 1,
            fontFamily: cssFont(item.font),
            fontWeight: item.bold ? 700 : 400,
            fontStyle: item.italic ? "italic" : "normal",
            justifyContent:
              item.align === "center"
                ? "center"
                : item.align === "right"
                  ? "flex-end"
                  : "flex-start",
          }}
        >
          {item.text}
        </span>
      );

    case "replace":
      return (
        <span
          /* The patch and the new wording, previewed exactly as the overlay
             will draw them: an opaque box in the sampled paper colour, with
             the text sitting on the ORIGINAL baseline rather than centred. */
          className="absolute inset-0 block overflow-visible whitespace-pre"
          style={{
            backgroundColor: item.background,
            color: item.color,
            fontSize: `${item.size * scale}px`,
            fontFamily: cssFont(item.font),
            fontWeight: item.bold ? 700 : 400,
            fontStyle: item.italic ? "italic" : "normal",
            lineHeight: 1,
          }}
        >
          <span
            className="absolute left-0"
            style={{ top: `${item.baseline * 100}%`, transform: "translateY(-100%)" }}
          >
            {item.text}
          </span>
        </span>
      );

    case "note":
      return (
        <div
          className="size-full overflow-hidden break-words p-1"
          style={{
            color: item.color,
            backgroundColor:
              item.variant === "stamp" ? `${item.background}1f` : item.background,
            border: `${item.variant === "stamp" ? 2.5 : 0.75}px solid ${item.color}`,
            fontSize: `${item.size * scale}px`,
            lineHeight: 1.18,
            fontFamily: cssFont(item.font),
            fontWeight: item.variant === "stamp" ? 700 : 400,
            textAlign: item.variant === "stamp" ? "center" : "left",
          }}
        >
          {item.text}
        </div>
      );

    case "link":
      return (
        <span
          className="block size-full"
          style={{
            backgroundColor: `${item.color}1a`,
            borderBottom: item.underline ? `1px solid ${item.color}` : "none",
          }}
        />
      );

    case "highlight":
      return (
        <div
          className="size-full"
          style={{ backgroundColor: item.color, opacity: item.opacity }}
        />
      );

    case "shape":
      return (
        <div
          className={cn("size-full", item.shape === "ellipse" && "rounded-[50%]")}
          style={{
            border: `${item.lineWidth * scale}px solid ${item.color}`,
            backgroundColor: item.fill ?? "transparent",
            opacity: item.opacity,
          }}
        />
      );

    case "ink":
      return (
        <svg
          className="size-full overflow-visible"
          viewBox="0 0 1 1"
          preserveAspectRatio="none"
          aria-hidden
        >
          {item.strokes.map((stroke, index) => (
            <polyline
              key={index}
              points={stroke.map((point) => `${point.x},${point.y}`).join(" ")}
              fill="none"
              stroke={item.color}
              strokeOpacity={item.opacity}
              strokeWidth={Math.max(1, item.lineWidth * scale)}
              strokeLinecap="round"
              strokeLinejoin="round"
              // Without this the stroke is scaled by the 1x1 viewBox and a
              // 2pt pen renders two boxes wide.
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      );
  }
}

/**
 * The object URL is written straight onto the <img>, not held in state: there
 * is nothing to re-render when it changes, and state would mean a synchronous
 * setState inside an effect. Revoked on cleanup, so a signature dragged
 * around for a while does not leak a blob per move.
 */
function ImageView({ data }: { data: Uint8Array }) {
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const image = ref.current;
    if (!image) return;
    const url = URL.createObjectURL(new Blob([data as BlobPart]));
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [data]);

  return (
    // eslint-disable-next-line @next/next/no-img-element -- a blob URL for a canvas bitmap, with no intrinsic size for next/image to optimise.
    <img ref={ref} alt="" className="size-full object-contain" draggable={false} />
  );
}

/** The browser stand-in for each standard-14 family. */
function cssFont(family: string | undefined): string {
  if (family === "times") return "'Times New Roman', Times, serif";
  if (family === "courier") return "'Courier New', Courier, monospace";
  return "Helvetica, Arial, sans-serif";
}

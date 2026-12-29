"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronUp, ChevronDown, Copy, RotateCw, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PagePlan } from "@/types/pdf-edit";
import type { PageResolver, ResolvedPage } from "./resolve-page";

/**
 * The page rail: every OUTPUT page as a thumbnail, reorderable, rotatable and
 * deletable.
 *
 * Reordering is HTML drag-and-drop with explicit move-up / move-down buttons
 * beside it. The buttons are not a fallback nobody uses - a pointer drag is
 * unusable from a keyboard and awkward on a phone, and "move this page one
 * place up" is the operation most people actually want.
 */

export function PageRail({
  resolve,
  plan,
  current,
  disabled,
  labels,
  onSelect,
  onMove,
  onRotate,
  onDuplicate,
  onDelete,
}: {
  resolve: PageResolver;
  plan: PagePlan;
  /** Index into `plan`, not into the original document. */
  current: number;
  disabled: boolean;
  labels: {
    page: (index: number) => string;
    rotate: string;
    duplicate: string;
    remove: string;
    moveUp: string;
    moveDown: string;
  };
  onSelect: (index: number) => void;
  onMove: (from: number, to: number) => void;
  onRotate: (index: number) => void;
  onDuplicate: (index: number) => void;
  onDelete: (index: number) => void;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  return (
    <ol className="flex max-h-[32rem] flex-col gap-3 overflow-y-auto pr-1 lg:max-h-[46rem]">
      {plan.map((entry, index) => (
        <li
          key={`${entry.source}-${index}`}
          draggable={!disabled}
          onDragStart={() => setDragging(index)}
          onDragEnd={() => {
            setDragging(null);
            setOver(null);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(index);
          }}
          onDrop={(event) => {
            event.preventDefault();
            if (dragging !== null && dragging !== index) onMove(dragging, index);
            setDragging(null);
            setOver(null);
          }}
          className={cn(
            "group relative rounded-xl border p-2 transition-colors",
            index === current
              ? "border-brand-400 bg-brand-50/70"
              : "border-slate-200 bg-white hover:border-brand-200",
            over === index && dragging !== null && dragging !== index
              ? "ring-2 ring-brand-400"
              : "",
            dragging === index ? "opacity-50" : "",
          )}
        >
          {/* The whole thumbnail is the page's select control, and it is
              named here rather than on the canvas inside it: a button whose
              accessible name is assembled from a nested image label and a
              loose number reads as "Page 2 2". */}
          <button
            type="button"
            onClick={() => onSelect(index)}
            className="block w-full"
            aria-label={labels.page(index + 1)}
            aria-current={index === current}
          >
            <Thumbnail
              page={resolve(entry.source)}
              rotate={entry.rotate}
              id={`${entry.source}`}
            />
            <span className="mt-1 block text-center text-xs font-semibold text-slate-500">
              {index + 1}
            </span>
          </button>

          <div className="mt-1 flex items-center justify-center gap-0.5">
            <RailButton
              label={labels.moveUp}
              disabled={disabled || index === 0}
              onClick={() => onMove(index, index - 1)}
            >
              <ChevronUp className="size-3.5" aria-hidden />
            </RailButton>
            <RailButton
              label={labels.moveDown}
              disabled={disabled || index === plan.length - 1}
              onClick={() => onMove(index, index + 1)}
            >
              <ChevronDown className="size-3.5" aria-hidden />
            </RailButton>
            <RailButton
              label={labels.rotate}
              disabled={disabled}
              onClick={() => onRotate(index)}
            >
              <RotateCw className="size-3.5" aria-hidden />
            </RailButton>
            <RailButton
              label={labels.duplicate}
              disabled={disabled}
              onClick={() => onDuplicate(index)}
            >
              <Copy className="size-3.5" aria-hidden />
            </RailButton>
            <RailButton
              label={labels.remove}
              // The last page is never removable: a PDF with no pages is not
              // a file anyone wanted.
              disabled={disabled || plan.length <= 1}
              danger
              onClick={() => onDelete(index)}
            >
              <Trash2 className="size-3.5" aria-hidden />
            </RailButton>
          </div>
        </li>
      ))}
    </ol>
  );
}

function RailButton({
  label,
  disabled,
  danger,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  danger?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-6 items-center justify-center rounded-md text-slate-500 transition-colors disabled:opacity-30",
        danger
          ? "hover:bg-rose-50 hover:text-rose-600"
          : "hover:bg-brand-100 hover:text-brand-700",
      )}
    >
      {children}
    </button>
  );
}

/** A thumbnail is rendered once at a fixed width and then left alone. */
function Thumbnail({
  page,
  rotate,
  id,
}: {
  page: ResolvedPage | null;
  rotate: number;
  /** Changes when the entry points somewhere else, forcing a repaint. */
  id: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = page?.size;
  const aspect = size && size.height > 0 ? size.width / size.height : 0.707;
  const quarter = rotate % 180 !== 0;
  const renderable = page?.kind === "render" ? page : null;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !renderable) return;
    void renderable.source.render(renderable.page, canvas, THUMB_WIDTH);
  }, [renderable, id]);

  return (
    <span
      className="flex items-center justify-center overflow-hidden rounded-md bg-slate-100"
      style={{ aspectRatio: quarter ? 1 / aspect : aspect }}
    >
      {renderable ? (
        <canvas
          ref={ref}
          aria-hidden
          // Rotation is previewed with a transform rather than re-rendered:
          // turning a page must not cost a full re-raster of its thumbnail.
          style={{
            transform: `rotate(${rotate}deg)`,
            width: quarter ? undefined : "100%",
            height: quarter ? "100%" : undefined,
            aspectRatio: aspect,
          }}
        />
      ) : (
        <span
          aria-hidden
          className="block size-full bg-white shadow-inner ring-1 ring-inset ring-slate-200"
        />
      )}
    </span>
  );
}

const THUMB_WIDTH = 150;

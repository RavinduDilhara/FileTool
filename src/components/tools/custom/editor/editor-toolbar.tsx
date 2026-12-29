"use client";

import {
  Circle,
  Highlighter,
  ImagePlus,
  Link2,
  Minus,
  MousePointer2,
  Pencil,
  PenLine,
  Redo2,
  Square,
  Stamp,
  StickyNote,
  TextCursorInput,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  HIGHLIGHT_SWATCHES,
  SWATCHES,
  type EditorMode,
  type Palette,
} from "./model";

/**
 * The tool strip.
 *
 * Modes on the left, document actions on the right, and the properties that
 * apply to whatever is about to be drawn on a second row. Deliberately one
 * flat row of modes rather than nested menus: there are nine of them, they
 * all fit, and a menu would hide the thing the page exists for.
 */

export type ToolbarLabels = Record<EditorMode | "sign" | "image", string> & {
  undo: string;
  redo: string;
  zoomIn: string;
  zoomOut: string;
  colour: string;
  thickness: string;
  fontSize: string;
  fill: string;
  none: string;
};

const MODES: { mode: EditorMode; Icon: typeof Type }[] = [
  { mode: "select", Icon: MousePointer2 },
  { mode: "editText", Icon: TextCursorInput },
  { mode: "text", Icon: Type },
  { mode: "draw", Icon: Pencil },
  { mode: "highlight", Icon: Highlighter },
  { mode: "line", Icon: Minus },
  { mode: "rect", Icon: Square },
  { mode: "ellipse", Icon: Circle },
  { mode: "link", Icon: Link2 },
  { mode: "note", Icon: StickyNote },
  { mode: "stamp", Icon: Stamp },
];

export function EditorToolbar({
  mode,
  palette,
  zoom,
  canUndo,
  canRedo,
  disabled,
  labels,
  onMode,
  onPalette,
  onZoom,
  onUndo,
  onRedo,
  onSign,
  onImage,
}: {
  mode: EditorMode;
  palette: Palette;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  disabled: boolean;
  labels: ToolbarLabels;
  onMode: (mode: EditorMode) => void;
  onPalette: (patch: Partial<Palette>) => void;
  onZoom: (zoom: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSign: () => void;
  onImage: () => void;
}) {
  // A highlighter wants pale yellows; a pen wants ink colours. Showing the
  // same eight swatches for both would make one of the two useless.
  const swatches = mode === "highlight" ? HIGHLIGHT_SWATCHES : SWATCHES;

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white/80 p-2 shadow-sm backdrop-blur">
      <div className="flex flex-wrap items-center gap-1">
        {MODES.map(({ mode: value, Icon }) => (
          <ToolButton
            key={value}
            label={labels[value]}
            active={mode === value}
            disabled={disabled}
            onClick={() => onMode(value)}
          >
            <Icon className="size-4" aria-hidden />
          </ToolButton>
        ))}

        <Divider />

        <ToolButton label={labels.sign} disabled={disabled} onClick={onSign}>
          <PenLine className="size-4" aria-hidden />
        </ToolButton>
        <ToolButton label={labels.image} disabled={disabled} onClick={onImage}>
          <ImagePlus className="size-4" aria-hidden />
        </ToolButton>

        <Divider />

        <ToolButton
          label={labels.undo}
          disabled={disabled || !canUndo}
          onClick={onUndo}
        >
          <Undo2 className="size-4" aria-hidden />
        </ToolButton>
        <ToolButton
          label={labels.redo}
          disabled={disabled || !canRedo}
          onClick={onRedo}
        >
          <Redo2 className="size-4" aria-hidden />
        </ToolButton>

        <div className="ml-auto flex items-center gap-1">
          <ToolButton
            label={labels.zoomOut}
            disabled={disabled || zoom <= 0.5}
            onClick={() => onZoom(round(zoom - 0.25))}
          >
            <ZoomOut className="size-4" aria-hidden />
          </ToolButton>
          <span className="w-12 text-center text-xs font-semibold tabular-nums text-slate-600">
            {Math.round(zoom * 100)}%
          </span>
          <ToolButton
            label={labels.zoomIn}
            disabled={disabled || zoom >= 3}
            onClick={() => onZoom(round(zoom + 0.25))}
          >
            <ZoomIn className="size-4" aria-hidden />
          </ToolButton>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-2">
        <fieldset className="flex items-center gap-1.5">
          <legend className="sr-only">{labels.colour}</legend>
          {swatches.map((swatch) => (
            <button
              key={swatch}
              type="button"
              title={swatch}
              aria-label={swatch}
              aria-pressed={palette.color === swatch}
              disabled={disabled}
              onClick={() => onPalette({ color: swatch })}
              style={{ backgroundColor: swatch }}
              className={cn(
                "size-5 rounded-full border transition-transform",
                palette.color === swatch
                  ? "scale-110 border-slate-900 ring-2 ring-brand-300"
                  : "border-slate-300 hover:scale-110",
              )}
            />
          ))}
        </fieldset>

        <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          {labels.thickness}
          <input
            type="range"
            min={1}
            max={12}
            step={1}
            disabled={disabled}
            value={palette.lineWidth}
            onChange={(event) =>
              onPalette({ lineWidth: Number(event.target.value) })
            }
            className="w-24 accent-brand-600"
          />
        </label>

        <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          {labels.fontSize}
          <input
            type="number"
            min={6}
            max={96}
            disabled={disabled}
            value={palette.fontSize}
            onChange={(event) =>
              onPalette({ fontSize: Number(event.target.value) || 12 })
            }
            className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-sm font-normal text-slate-900 outline-none focus:border-brand-300"
          />
        </label>

        <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          {labels.fill}
          <input
            type="color"
            disabled={disabled}
            value={palette.fill ?? "#ffffff"}
            onChange={(event) => onPalette({ fill: event.target.value })}
            className="size-6 cursor-pointer rounded border border-slate-200 bg-white"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPalette({ fill: null })}
            className={cn(
              "rounded-md px-2 py-0.5 text-xs font-semibold",
              palette.fill === null
                ? "bg-brand-100 text-brand-700"
                : "text-slate-500 hover:bg-slate-100",
            )}
          >
            {labels.none}
          </button>
        </label>
      </div>
    </div>
  );
}

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-9 items-center justify-center rounded-xl transition-colors disabled:opacity-40",
        active
          ? "bg-gradient-to-br from-brand-600 to-fuchsia-600 text-white shadow-sm"
          : "text-slate-600 hover:bg-brand-50 hover:text-brand-700",
      )}
    >
      {children}
    </button>
  );
}

const Divider = () => <span className="mx-1 h-6 w-px bg-slate-200" aria-hidden />;

const round = (value: number) => Math.round(value * 100) / 100;

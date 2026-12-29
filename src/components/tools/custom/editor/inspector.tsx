"use client";

import { ArrowUpToLine, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FontFamily, OverlayItem } from "@/types/pdf-edit";

/**
 * Properties of whatever is selected.
 *
 * Driven off the item's own `kind`, so adding a kind to the union surfaces
 * here as a missing branch rather than as a silently uneditable annotation.
 */

export type InspectorLabels = {
  text: string;
  fontSize: string;
  colour: string;
  font: string;
  bold: string;
  italic: string;
  align: string;
  opacity: string;
  thickness: string;
  fill: string;
  none: string;
  bringToFront: string;
  remove: string;
  nothingSelected: string;
  background: string;
  revert: string;
  replacesOriginal: string;
  url: string;
  urlPlaceholder: string;
  underline: string;
  urlMissing: string;
};

export function Inspector({
  item,
  disabled,
  labels,
  onChange,
  onFront,
  onRemove,
}: {
  item: OverlayItem | undefined;
  disabled: boolean;
  labels: InspectorLabels;
  onChange: (patch: Partial<OverlayItem>) => void;
  onFront: () => void;
  onRemove: () => void;
}) {
  if (!item) {
    return (
      <p className="rounded-2xl border border-dashed border-slate-200 p-3 text-xs text-slate-500">
        {labels.nothingSelected}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3">
      {item.kind === "link" && (
        <>
          <Field label={labels.url}>
            <input
              type="url"
              inputMode="url"
              aria-label={labels.url}
              placeholder={labels.urlPlaceholder}
              disabled={disabled}
              value={item.url}
              onChange={(event) => onChange({ url: event.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-900 outline-none focus:border-brand-300"
            />
          </Field>
          {item.url.trim().length === 0 ? (
            <p className="text-xs font-medium text-amber-700">{labels.urlMissing}</p>
          ) : null}
          <Toggle
            label={labels.underline}
            on={item.underline}
            disabled={disabled}
            onClick={() => onChange({ underline: !item.underline })}
          />
        </>
      )}

      {item.kind === "replace" && (
        <p className="rounded-xl bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
          {labels.replacesOriginal}
          <span className="mt-0.5 block truncate font-semibold text-slate-800">
            {item.original}
          </span>
        </p>
      )}

      {(item.kind === "text" || item.kind === "note" || item.kind === "replace") && (
        <>
          <Field label={labels.text}>
            <textarea
              rows={item.kind === "note" ? 3 : 1}
              /* Named explicitly. The wrapping <label> would otherwise give
                 this control an accessible name of the label text PLUS its
                 own value - "TextYour text" - which is unusable to a screen
                 reader and to anything else that looks a control up by
                 name. */
              aria-label={labels.text}
              disabled={disabled}
              value={item.text}
              onChange={(event) => onChange({ text: event.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-900 outline-none focus:border-brand-300"
            />
          </Field>

          <div className="flex items-end gap-2">
            <Field label={labels.fontSize}>
              <input
                type="number"
                min={4}
                max={144}
                disabled={disabled}
                value={item.size}
                onChange={(event) =>
                  onChange({ size: Number(event.target.value) || 12 })
                }
                className="w-20 rounded-xl border border-slate-200 px-2 py-1.5 text-sm font-normal text-slate-900 outline-none focus:border-brand-300"
              />
            </Field>
            <Field label={labels.font}>
              <select
                disabled={disabled}
                value={item.font ?? "helvetica"}
                onChange={(event) =>
                  onChange({ font: event.target.value as FontFamily })
                }
                className="rounded-xl border border-slate-200 px-2 py-1.5 text-sm font-normal text-slate-900 outline-none focus:border-brand-300"
              >
                <option value="helvetica">Helvetica</option>
                <option value="times">Times</option>
                <option value="courier">Courier</option>
              </select>
            </Field>
          </div>
        </>
      )}

      {(item.kind === "text" || item.kind === "replace") && (
        <div className="flex flex-wrap items-center gap-2">
          <Toggle
            label={labels.bold}
            on={item.bold === true}
            disabled={disabled}
            onClick={() => onChange({ bold: !item.bold })}
          />
          <Toggle
            label={labels.italic}
            on={item.italic === true}
            disabled={disabled}
            onClick={() => onChange({ italic: !item.italic })}
          />
          {item.kind === "text" ? (
          <Field label={labels.align}>
            <select
              disabled={disabled}
              value={item.align ?? "left"}
              onChange={(event) =>
                onChange({
                  align: event.target.value as "left" | "center" | "right",
                })
              }
              className="rounded-xl border border-slate-200 px-2 py-1.5 text-sm font-normal text-slate-900 outline-none focus:border-brand-300"
            >
              <option value="left">◀</option>
              <option value="center">◆</option>
              <option value="right">▶</option>
            </select>
          </Field>
          ) : null}
        </div>
      )}

      {item.kind === "replace" && (
        <Field label={labels.background}>
          <input
            type="color"
            disabled={disabled}
            value={item.background}
            onChange={(event) => onChange({ background: event.target.value })}
            className="h-8 w-full cursor-pointer rounded-lg border border-slate-200 bg-white"
          />
        </Field>
      )}

      {item.kind !== "image" && item.kind !== "ink" && item.kind !== "link" && (
        <Field label={labels.colour}>
          <input
            type="color"
            disabled={disabled}
            value={item.color}
            onChange={(event) => onChange({ color: event.target.value })}
            className="h-8 w-full cursor-pointer rounded-lg border border-slate-200 bg-white"
          />
        </Field>
      )}

      {item.kind === "ink" && (
        <>
          <Field label={labels.colour}>
            <input
              type="color"
              disabled={disabled}
              value={item.color}
              onChange={(event) => onChange({ color: event.target.value })}
              className="h-8 w-full cursor-pointer rounded-lg border border-slate-200 bg-white"
            />
          </Field>
          <Range
            label={labels.thickness}
            min={1}
            max={12}
            step={1}
            disabled={disabled}
            value={item.lineWidth}
            onChange={(lineWidth) => onChange({ lineWidth })}
          />
        </>
      )}

      {item.kind === "shape" && (
        <>
          <Range
            label={labels.thickness}
            min={0.5}
            max={12}
            step={0.5}
            disabled={disabled}
            value={item.lineWidth}
            onChange={(lineWidth) => onChange({ lineWidth })}
          />
          <Field label={labels.fill}>
            <div className="flex items-center gap-2">
              <input
                type="color"
                disabled={disabled}
                value={item.fill ?? "#ffffff"}
                onChange={(event) => onChange({ fill: event.target.value })}
                className="h-8 w-full cursor-pointer rounded-lg border border-slate-200 bg-white"
              />
              <Toggle
                label={labels.none}
                on={item.fill === null}
                disabled={disabled}
                onClick={() => onChange({ fill: item.fill === null ? "#ffffff" : null })}
              />
            </div>
          </Field>
        </>
      )}

      {(item.kind === "highlight" ||
        item.kind === "shape" ||
        item.kind === "ink") && (
        <Range
          label={labels.opacity}
          min={0.1}
          max={1}
          step={0.05}
          disabled={disabled}
          value={item.opacity}
          onChange={(opacity) => onChange({ opacity })}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        {item.kind === "replace" && item.text !== item.original ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={disabled}
            onClick={() => onChange({ text: item.original })}
          >
            <RotateCcw className="size-3.5" aria-hidden />
            {labels.revert}
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={disabled}
          onClick={onFront}
        >
          <ArrowUpToLine className="size-3.5" aria-hidden />
          {labels.bringToFront}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={disabled}
          onClick={onRemove}
          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
        >
          <Trash2 className="size-3.5" aria-hidden />
          {labels.remove}
        </Button>
      </div>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
      {label}
      {children}
    </label>
  );
}

function Range({
  label,
  min,
  max,
  step,
  value,
  disabled,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <Field label={label}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-brand-600"
      />
    </Field>
  );
}

function Toggle({
  label,
  on,
  disabled,
  onClick,
}: {
  label: string;
  on: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={
        on
          ? "rounded-lg bg-brand-100 px-2.5 py-1 text-xs font-semibold text-brand-700"
          : "rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100"
      }
    >
      {label}
    </button>
  );
}

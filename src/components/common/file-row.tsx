"use client";

import { FileIcon, X } from "lucide-react";

export function FileRow({
  name,
  size,
  removeLabel,
  onRemove,
}: {
  name: string;
  size: string;
  removeLabel: string;
  onRemove?: () => void;
}) {
  return (
    <li className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm transition-colors hover:border-brand-200">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-50 to-fuchsia-50 text-brand-600">
        <FileIcon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">
        {name}
      </span>
      <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
        {size}
      </span>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${removeLabel}: ${name}`}
          className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </li>
  );
}

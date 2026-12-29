"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, FilePlus2, FileUp, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * "Add pages": a blank sheet, or every page of another PDF.
 *
 * A two-item menu rather than two buttons, because inserting pages is one
 * intention with two sources, and the toolbar beside it is already nine
 * tools wide.
 */
export function AddPagesMenu({
  disabled,
  labels,
  onBlank,
  onFile,
}: {
  disabled: boolean;
  labels: { add: string; blank: string; fromFile: string };
  onBlank: () => void;
  onFile: (file: File) => void;
}) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);

  // Close on a click anywhere else, and on Escape. Without the first, the
  // menu stays open behind whatever the user does next.
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700 disabled:opacity-40"
      >
        <Plus className="size-4" aria-hidden />
        {labels.add}
        <ChevronDown className="size-3.5" aria-hidden />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute left-0 top-full z-20 mt-1 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-card"
        >
          <MenuItem
            icon={<FilePlus2 className="size-4" aria-hidden />}
            onClick={() => {
              setOpen(false);
              onBlank();
            }}
          >
            {labels.blank}
          </MenuItem>
          <MenuItem
            icon={<FileUp className="size-4" aria-hidden />}
            onClick={() => {
              setOpen(false);
              input.current?.click();
            }}
          >
            {labels.fromFile}
          </MenuItem>
        </div>
      ) : null}

      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          // Reset first: picking the same file twice in a row fires no
          // change event otherwise.
          event.target.value = "";
          if (picked) onFile(picked);
        }}
      />
    </div>
  );
}

function MenuItem({
  icon,
  onClick,
  children,
}: {
  icon: React.ReactNode;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-slate-700",
        "hover:bg-brand-50 hover:text-brand-700",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

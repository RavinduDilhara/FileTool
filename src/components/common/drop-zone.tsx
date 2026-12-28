"use client";

import { useRef, useState, type DragEvent } from "react";
import { UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Layer 2: drag/drop + file picker. Knows nothing about tools or processors —
 * `accept` and `multiple` are passed in, so this is reusable verbatim.
 */
export function DropZone({
  accept,
  multiple,
  label,
  hint,
  browseLabel,
  disabled,
  onFiles,
}: {
  accept: string;
  multiple: boolean;
  label: string;
  hint: string;
  browseLabel: string;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isOver, setIsOver] = useState(false);

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsOver(false);
    if (disabled) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={handleDrop}
      className={cn(
        "flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed p-10 text-center transition-all duration-200",
        // The drag state is a clear, colourful change rather than a grey one:
        // "you may drop here" has to read at a glance while a file is in hand.
        isOver
          ? "scale-[1.01] border-brand-400 bg-gradient-to-b from-brand-50 to-fuchsia-50"
          : "border-slate-300 bg-white/60 hover:border-brand-300 hover:bg-brand-50/40",
        disabled && "pointer-events-none opacity-50",
      )}
    >
      <span
        className={cn(
          "flex size-14 items-center justify-center rounded-2xl transition-colors",
          isOver
            ? "bg-brand-600 text-white"
            : "bg-gradient-to-br from-brand-50 to-fuchsia-50 text-brand-600 ring-1 ring-inset ring-brand-100",
        )}
      >
        <UploadCloud className="size-7" aria-hidden />
      </span>
      <p className="text-base font-semibold text-slate-900">{label}</p>
      <p className="text-sm text-slate-500">{hint}</p>
      <Button
        type="button"
        size="lg"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        {browseLabel}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length) onFiles(files);
          // Allow re-selecting the same file after a reset.
          event.target.value = "";
        }}
      />
    </div>
  );
}

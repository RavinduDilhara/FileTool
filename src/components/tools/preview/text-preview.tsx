"use client";

import { useMemo } from "react";
import type { OutputFile } from "@/types/processor";

const MAX_PREVIEW_BYTES = 200_000;

export function TextPreview({ output }: { output: OutputFile }) {
  const text = useMemo(() => {
    const slice = output.data.subarray(0, MAX_PREVIEW_BYTES);
    return new TextDecoder().decode(slice);
  }, [output]);

  return (
    <pre className="max-h-80 overflow-auto rounded-md bg-slate-50 p-3 text-xs leading-relaxed">
      <code>{text}</code>
    </pre>
  );
}

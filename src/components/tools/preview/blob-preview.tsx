"use client";

import { useEffect, useRef } from "react";
import { createPreviewUrl } from "@/lib/files/download";
import type { OutputFile } from "@/types/processor";

/**
 * Renders an image output.
 *
 * PDFs used to come here too, as `<object type="application/pdf">`; they now go
 * to `PdfPreview`, which renders page 1 to a canvas and therefore also works on
 * mobile. This component is images only.
 *
 * The object URL is written straight to the DOM node rather than held in state:
 * a URL can only exist after commit, so storing it in state would force an
 * extra render on every preview. The effect's cleanup revokes it — a leaked
 * object URL pins the whole output buffer for the life of the document.
 */
export function BlobPreview({ output }: { output: OutputFile }) {
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const { url, revoke } = createPreviewUrl(output);
    const element = ref.current;
    element?.setAttribute("src", url);
    return () => {
      element?.removeAttribute("src");
      revoke();
    };
  }, [output]);

  return (
    // eslint-disable-next-line @next/next/no-img-element -- blob URL, not a remote asset
    <img
      ref={ref}
      alt={output.name}
      className="max-h-80 rounded-md bg-slate-50"
    />
  );
}

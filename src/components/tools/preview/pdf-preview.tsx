"use client";

import { useEffect, useRef, useState } from "react";
import { useDynamicTranslations } from "@/i18n/dynamic";
import { loadPdfJs, PDF_DOCUMENT_OPTIONS } from "@/lib/pdf/worker";
import type { OutputFile } from "@/types/processor";

/** Rendered width in CSS pixels. Height follows the page's aspect ratio. */
const PREVIEW_WIDTH = 480;

/**
 * Render page 1 of a PDF result to a canvas.
 *
 * Replaces `<object type="application/pdf">`, which renders nothing on most
 * mobile browsers and hands control to a plugin on the rest. Page 1 plus a page
 * count answers the only question a result preview needs to: did the merge,
 * split or rotation do what I asked?
 *
 * pdf.js is ~440 kB and is imported only here, only after a PDF result exists -
 * a text or spreadsheet tool never fetches it.
 */
export function PdfPreview({ output }: { output: OutputFile }) {
  const t = useDynamicTranslations();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | null = null;

    void (async () => {
      try {
        const pdfjs = await loadPdfJs();

        /*
         * pdf.js DETACHES the buffer it is given when it hands the data to its
         * worker. `output.data` is still needed for the download button and the
         * ZIP, so pass a copy - this is the difference between a preview and a
         * result the user can no longer save.
         */
        const loadingTask = pdfjs.getDocument({
          ...PDF_DOCUMENT_OPTIONS,
          data: output.data.slice(),
        });
        destroy = () => loadingTask.destroy();

        const document = await loadingTask.promise;
        if (cancelled) return;
        setPageCount(document.numPages);

        const page = await document.getPage(1);
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return;

        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: PREVIEW_WIDTH / base.width });
        const context = canvas.getContext("2d");
        if (!context) {
          setFailed(true);
          return;
        }

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        await page.render({ canvas, canvasContext: context, viewport }).promise;
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      // Tears down pdf.js's own worker; leaving it running pins the document.
      void destroy?.();
    };
  }, [output]);

  if (failed) {
    return (
      <p className="text-xs text-slate-500">{t("common.previewUnavailable")}</p>
    );
  }

  return (
    <figure className="flex flex-col items-start gap-2">
      <canvas
        ref={canvasRef}
        className="max-w-full rounded-md border border-slate-200 bg-white"
        aria-label={output.name}
      />
      {pageCount !== null ? (
        <figcaption className="text-xs text-slate-500">
          {t("common.pageCount", { count: pageCount })}
        </figcaption>
      ) : null}
    </figure>
  );
}

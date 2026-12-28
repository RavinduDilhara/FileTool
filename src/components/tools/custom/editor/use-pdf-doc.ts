"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";

/**
 * One pdf.js document, loaded once and shared by the stage and every
 * thumbnail.
 *
 * Loading per canvas would mean re-parsing the file for each of a 300-page
 * document's thumbnails. It would also be wrong: `getDocument` DETACHES the
 * ArrayBuffer it is handed, so the second call gets an empty buffer and the
 * document fails to open - a bug that shows up as "page 2 onwards is blank"
 * rather than as an error.
 */

export type PageSize = { width: number; height: number };

export type PdfDoc = {
  status: "loading" | "ready" | "error";
  error: string | null;
  pageCount: number;
  /** Natural size at scale 1, in CSS pixels, WITH the file's own rotation. */
  sizes: PageSize[];
  /** Paint a page into a canvas at a given CSS width. Safe to call often. */
  render: (page: number, canvas: HTMLCanvasElement, cssWidth: number) => Promise<void>;
};

const MAX_DEVICE_SCALE = 2;

export function usePdfDoc(file: File): PdfDoc {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<PageSize[]>([]);
  const [error, setError] = useState<string | null>(null);

  /*
   * One in-flight render per canvas. A canvas that is asked to re-render
   * while a previous task is still running throws in pdf.js, which during a
   * zoom drag or a fast page flick is not an edge case but the normal path.
   */
  const tasks = useRef(new WeakMap<HTMLCanvasElement, RenderTask>());

  useEffect(() => {
    let cancelled = false;
    /* Destroying the LOADING TASK tears down the document and its worker
       together; `PDFDocumentProxy` alone does not expose that in v6's
       types. */
    let task: PDFDocumentLoadingTask | null = null;

    void (async () => {
      try {
        const [{ loadPdfJs, PDF_DOCUMENT_OPTIONS }, buffer] = await Promise.all([
          import("@/lib/pdf/worker"),
          file.arrayBuffer(),
        ]);
        const pdfjs = await loadPdfJs();
        task = pdfjs.getDocument({
          ...PDF_DOCUMENT_OPTIONS,
          data: new Uint8Array(buffer),
        });
        const opened = await task.promise;
        if (cancelled) return;

        // Measure every page up front: the rail has to lay out thumbnails of
        // the right shape before any of them has been painted, and a mixed
        // portrait/landscape document otherwise reflows as they arrive.
        const measured: PageSize[] = [];
        for (let index = 1; index <= opened.numPages; index += 1) {
          const page = await opened.getPage(index);
          const viewport = page.getViewport({ scale: 1 });
          measured.push({ width: viewport.width, height: viewport.height });
        }
        if (cancelled) return;

        setSizes(measured);
        setDoc(opened);
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "errors.pdfUnreadable");
      }
    })();

    return () => {
      cancelled = true;
      void task?.destroy();
    };
  }, [file]);

  return useMemo<PdfDoc>(() => {
    const render = async (
      page: number,
      canvas: HTMLCanvasElement,
      cssWidth: number,
    ) => {
      if (!doc || cssWidth <= 0) return;

      tasks.current.get(canvas)?.cancel();

      const proxy = await doc.getPage(Math.min(page + 1, doc.numPages));
      const base = proxy.getViewport({ scale: 1 });
      const ratio = Math.min(globalThis.devicePixelRatio || 1, MAX_DEVICE_SCALE);
      const viewport = proxy.getViewport({ scale: (cssWidth / base.width) * ratio });

      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) return;
      // A PDF page is transparent where nothing is drawn; without this a
      // scanned page shows the app's background through its margins.
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);

      const task = proxy.render({ canvas, canvasContext: context, viewport });
      tasks.current.set(canvas, task);
      try {
        await task.promise;
      } catch {
        // A cancelled render is the expected outcome of zooming, not a fault.
      }
    };

    return {
      status: error ? "error" : doc ? "ready" : "loading",
      error,
      pageCount: doc?.numPages ?? 0,
      sizes,
      render,
    };
  }, [doc, sizes, error]);
}

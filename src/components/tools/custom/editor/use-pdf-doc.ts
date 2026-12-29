"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import {
  classifyFont,
  combineTransforms,
  groupIntoLines,
  runGeometry,
  type TextRun,
} from "@/lib/pdf/text-runs";

/**
 * One pdf.js document, opened once and shared by the stage and every
 * thumbnail.
 *
 * Opening per canvas would mean re-parsing the file for each of a 300-page
 * document's thumbnails. It would also be wrong: `getDocument` DETACHES the
 * ArrayBuffer it is handed, so the second call gets an empty buffer and the
 * document fails to open - a bug that shows up as "page 2 onwards is blank"
 * rather than as an error.
 *
 * `openPdf` is deliberately NOT a hook. The editor can hold pages from a
 * second or third PDF the user inserted, and the number of documents is only
 * known at runtime - which rules out one `usePdfDoc` call per document, and
 * would otherwise mean a second copy of all of this for the imports.
 */

export type PageSize = { width: number; height: number };

/** The rendering surface of one opened document. */
export type PdfSource = {
  pageCount: number;
  /** Natural size at scale 1, in CSS pixels, WITH the file's own rotation. */
  sizes: PageSize[];
  /** Paint a page into a canvas at a given CSS width. Safe to call often. */
  render: (page: number, canvas: HTMLCanvasElement, cssWidth: number) => Promise<void>;
  /** The page's own text, as editable lines. Empty for a scanned page. */
  textRuns: (page: number) => Promise<TextRun[]>;
  destroy: () => void;
};

export type PdfDoc = PdfSource & {
  status: "loading" | "ready" | "error";
  error: string | null;
};

const MAX_DEVICE_SCALE = 2;

/** A source that is not open yet, so callers never branch on null. */
const EMPTY: PdfSource = {
  pageCount: 0,
  sizes: [],
  render: async () => {},
  textRuns: async () => [],
  destroy: () => {},
};

export async function openPdf(data: File | Uint8Array): Promise<PdfSource> {
  const [{ loadPdfJs, PDF_DOCUMENT_OPTIONS }, bytes] = await Promise.all([
    import("@/lib/pdf/worker"),
    data instanceof Uint8Array
      ? Promise.resolve(data)
      : data.arrayBuffer().then((buffer) => new Uint8Array(buffer)),
  ]);

  const pdfjs = await loadPdfJs();
  /* Destroying the LOADING TASK tears down the document and its worker
     together; `PDFDocumentProxy` alone does not expose that in v6's types. */
  const task: PDFDocumentLoadingTask = pdfjs.getDocument({
    ...PDF_DOCUMENT_OPTIONS,
    // A copy: pdf.js detaches what it is handed, and the caller may well
    // still need these bytes to send to the worker on export.
    data: new Uint8Array(bytes),
  });

  const doc = await task.promise;
  return fromProxy(doc, await measure(doc), () => void task.destroy());
}

function fromProxy(
  doc: PDFDocumentProxy,
  sizes: PageSize[],
  destroy: () => void,
): PdfSource {
  /*
   * One in-flight render per canvas. A canvas asked to re-render while a
   * previous task is still running throws in pdf.js, which during a zoom drag
   * or a fast page flick is not an edge case but the normal path.
   */
  const tasks = new WeakMap<HTMLCanvasElement, RenderTask>();

  const render = async (
    page: number,
    canvas: HTMLCanvasElement,
    cssWidth: number,
  ) => {
    if (cssWidth <= 0) return;
    tasks.get(canvas)?.cancel();

    const proxy = await doc.getPage(clampPage(page, doc.numPages));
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
    tasks.set(canvas, task);
    try {
      await task.promise;
    } catch {
      // A cancelled render is the expected outcome of zooming, not a fault.
    }
  };

  /**
   * The page's text layer, as lines a person could edit.
   *
   * Measured at scale 1, so a run's geometry is in points and does not depend
   * on how wide the editor happens to be rendering the page. The font name is
   * resolved through `commonObjs` when pdf.js has already loaded it - which
   * it has, because the page was rendered before this is ever called - and
   * quietly skipped when it has not.
   */
  const textRuns = async (page: number): Promise<TextRun[]> => {
    const proxy = await doc.getPage(clampPage(page, doc.numPages));
    const viewport = proxy.getViewport({ scale: 1 });
    const content = await proxy.getTextContent();

    const runs: TextRun[] = [];
    for (const [index, item] of content.items.entries()) {
      if (!("str" in item) || item.str.length === 0) continue;

      const style = content.styles[item.fontName];
      const geometry = runGeometry(
        combineTransforms(viewport.transform, item.transform),
        item.width,
        style,
        { width: viewport.width, height: viewport.height, scale: 1 },
      );
      if (!geometry) continue;

      let embeddedName: string | undefined;
      try {
        const font: unknown = proxy.commonObjs.has(item.fontName)
          ? proxy.commonObjs.get(item.fontName)
          : null;
        if (font && typeof font === "object" && "name" in font) {
          embeddedName = String((font as { name: unknown }).name);
        }
      } catch {
        // The font object is not resolved yet. The CSS family alone is a
        // worse guess, not no guess.
      }

      runs.push({
        id: `run-${page}-${index}`,
        text: item.str,
        ...geometry,
        ...classifyFont(style?.fontFamily, embeddedName),
      });
    }

    return groupIntoLines(runs);
  };

  return { pageCount: doc.numPages, sizes, render, textRuns, destroy };
}

/**
 * Every page's size, measured before the document is handed over.
 *
 * Awaited rather than filled in as it goes: the array is read during render
 * to give each thumbnail its aspect ratio, and an array that grows without a
 * state change would leave a mixed portrait/landscape document laid out
 * wrongly until something unrelated re-rendered it.
 */
async function measure(doc: PDFDocumentProxy): Promise<PageSize[]> {
  const sizes: PageSize[] = [];

  for (let index = 1; index <= doc.numPages; index += 1) {
    const page = await doc.getPage(index);
    const viewport = page.getViewport({ scale: 1 });
    sizes.push({ width: viewport.width, height: viewport.height });
  }

  return sizes;
}

function clampPage(page: number, count: number): number {
  return Math.min(Math.max(page + 1, 1), Math.max(count, 1));
}

export function usePdfDoc(file: File): PdfDoc {
  const [source, setSource] = useState<PdfSource | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let opened: PdfSource | null = null;

    void openPdf(file)
      .then((result) => {
        opened = result;
        if (cancelled) result.destroy();
        else setSource(result);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "errors.pdfUnreadable");
      });

    return () => {
      cancelled = true;
      opened?.destroy();
    };
  }, [file]);

  return useMemo<PdfDoc>(
    () => ({
      ...(source ?? EMPTY),
      status: error ? "error" : source ? "ready" : "loading",
      error,
    }),
    [source, error],
  );
}

/**
 * The documents the user has inserted pages from, opened and kept alive.
 *
 * Keyed by the same id the page plan uses, so a plan entry can be resolved to
 * a renderer without the rail or the stage knowing anything about where a
 * page came from.
 */
export function useImportedPdfs(): {
  sources: Record<string, PdfSource>;
  /** Resolves with the opened document, because the state update lands later. */
  open: (id: string, file: File) => Promise<PdfSource>;
} {
  const [sources, setSources] = useState<Record<string, PdfSource>>({});

  /*
   * Held in a ref as well as in state, purely so the unmount cleanup can see
   * the documents opened AFTER it was registered. A cleanup that closed over
   * the state would capture the empty first render and tear nothing down.
   */
  const live = useRef<Record<string, PdfSource>>({});
  useEffect(() => {
    live.current = sources;
  }, [sources]);

  useEffect(
    () => () => {
      for (const source of Object.values(live.current)) source.destroy();
    },
    [],
  );

  const open = useCallback(async (id: string, file: File) => {
    const source = await openPdf(file);
    setSources((current) => ({ ...current, [id]: source }));
    // Handed back as well as stored: a caller that needs the page count has
    // it now, whereas `sources` will not carry it until the next render.
    return source;
  }, []);

  return { sources, open };
}

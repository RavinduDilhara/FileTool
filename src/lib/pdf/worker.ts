import type * as PdfJs from "pdfjs-dist";

/**
 * Served from `public/` by `scripts/copy-pdf-worker.mjs`.
 *
 * pdf.js ships its worker as a separate ESM file and resolves it at runtime, so
 * bundling it is not an option: it is copied into `public/vendor/` at build time
 * and referenced by absolute URL.
 */
export const PDF_WORKER_URL = "/vendor/pdf.worker.min.mjs";

/** Lazily-fetched runtime assets, copied alongside the worker. */
const PDF_ASSETS = "/vendor/pdfjs";

/**
 * Options that EVERY `getDocument` call must pass.
 *
 * Without `standardFontDataUrl`, a PDF that references the Standard 14 fonts
 * (Helvetica, Times, Courier, Symbol, ZapfDingbats) without embedding them —
 * which the spec explicitly permits, because a conforming reader is required
 * to have them — renders every glyph as .notdef, a tofu box. Layout, table
 * rules and images are unaffected, which makes it look like a font problem in
 * the source document rather than a missing asset. It is not: pdf.js simply
 * has no font data to rasterise, and says so only in a console warning.
 *
 * `cMapUrl` is the same failure for CJK and other predefined-encoding text,
 * `wasmUrl` for JBIG2/JPEG2000 images in scanned PDFs, `iccUrl` for colour
 * -managed documents.
 *
 * Absolute paths, deliberately: these are resolved by pdf.js on both the main
 * thread (the preview) and inside a nested worker (the converter), and a
 * relative URL would resolve differently in the two.
 */
export const PDF_DOCUMENT_OPTIONS = {
  standardFontDataUrl: `${PDF_ASSETS}/standard_fonts/`,
  cMapUrl: `${PDF_ASSETS}/cmaps/`,
  // pdfjs-dist ships the CMaps in its binary (packed) form.
  cMapPacked: true,
  wasmUrl: `${PDF_ASSETS}/wasm/`,
  iccUrl: `${PDF_ASSETS}/iccs/`,

  /*
   * MANDATORY, and not an optimisation. pdf.js only computes this itself when
   * the caller leaves it undefined, and that computation reads
   * `document.baseURI` — a bare `document`, not `globalThis.document`:
   *
   *   const useWorkerFetch = typeof src.useWorkerFetch === "boolean"
   *     ? src.useWorkerFetch
   *     : !!(... && cMapUrl && cMapPacked && standardFontDataUrl && wasmUrl
   *          && isValidFetchUrl(cMapUrl, document.baseURI) && ...);
   *
   * The `pdfToImage` processor runs inside OUR worker, where there is no
   * `document`, so evaluating that expression throws `ReferenceError:
   * document is not defined`. It never fired before the asset URLs above were
   * added only because `cMapUrl` was null and the `&&` chain short-circuited
   * before reaching `document` — so supplying the URLs is exactly what armed
   * it. Passing an explicit boolean takes the first branch and never
   * evaluates the second.
   *
   * `true` is also the behaviour we want: pdf.js fetches these assets inside
   * its own worker rather than routing them through the calling thread.
   */
  useWorkerFetch: true,

  /*
   * THE fix for "every glyph is an empty box".
   *
   * pdf.js has two ways to draw an embedded font: install it with the CSS
   * Font Loading API (`new FontFace(...)`) and let the canvas use it, or
   * rasterise the glyph outlines itself. It picks the first unless
   * `disableFontFace` says otherwise — and `disableFontFace` defaults to
   * FALSE regardless of whether that API actually exists.
   *
   * The `pdfToImage` processor renders to an OffscreenCanvas inside our
   * worker. A worker has no `document`, so there is no `document.fonts` to
   * install a FontFace into. pdf.js still takes that branch, the bind
   * silently fails, and the canvas draws every glyph as .notdef — a box.
   * Layout, rules and spacing are untouched, because those need no font.
   *
   * Standard-14 fonts (Helvetica, Times, Courier) escaped this: pdf.js maps
   * them to a generic family name the canvas resolves on its own. That is why
   * a page would come out with its footer legible and its body in boxes.
   *
   * So: off in a worker, on everywhere else. On the main thread (the result
   * preview) the FontFace path is both faster and better hinted, so we keep
   * it. Evaluated per realm at module load, which is the realm that uses it.
   */
  disableFontFace: typeof document === "undefined",
} as const;

/**
 * Import pdf.js and point it at that worker.
 *
 * One place, because there are now two callers in different threads: the
 * `pdfToImage` processor (inside our own worker, so pdf.js runs NESTED) and the
 * result preview (on the main thread). Setting `workerSrc` in only one of them
 * is a failure that appears solely at runtime, in one of the two.
 */
export async function loadPdfJs(): Promise<typeof PdfJs> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
  return pdfjs;
}

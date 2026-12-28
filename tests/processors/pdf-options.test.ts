import { describe, expect, it } from "vitest";
import { PDF_DOCUMENT_OPTIONS, PDF_WORKER_URL } from "@/lib/pdf/worker";

/**
 * Guards the two pdf.js options that are only wrong at runtime, in a browser
 * worker, and that no other test can reach. Both shipped broken once:
 *
 *   useWorkerFetch   omitted -> pdf.js computes it itself and reads a bare
 *                    `document.baseURI`, throwing "document is not defined"
 *                    inside the worker.
 *   disableFontFace  omitted -> defaults to false, so pdf.js tries to install
 *                    an embedded font through the FontFace API that a worker
 *                    does not have, and every glyph renders as a box.
 *
 * Vitest runs in the node environment, which — like a worker — has no
 * `document`. That makes this file a faithful stand-in for the worker realm.
 */
describe("pdf.js document options", () => {
  it("renders fonts without the FontFace API when there is no document", () => {
    expect(typeof document).toBe("undefined");
    expect(PDF_DOCUMENT_OPTIONS.disableFontFace).toBe(true);
  });

  it("pins useWorkerFetch so pdf.js never evaluates `document.baseURI`", () => {
    expect(typeof PDF_DOCUMENT_OPTIONS.useWorkerFetch).toBe("boolean");
  });

  it("points every lazily-fetched asset family at a copied directory", () => {
    const { standardFontDataUrl, cMapUrl, wasmUrl, iccUrl, cMapPacked } =
      PDF_DOCUMENT_OPTIONS;
    for (const url of [standardFontDataUrl, cMapUrl, wasmUrl, iccUrl]) {
      expect(url.startsWith("/vendor/pdfjs/")).toBe(true);
      // A trailing slash matters: pdf.js concatenates the filename directly.
      expect(url.endsWith("/")).toBe(true);
    }
    expect(cMapPacked).toBe(true);
    expect(PDF_WORKER_URL).toBe("/vendor/pdf.worker.min.mjs");
  });
});

import { degrees, PDFDocument, type PDFPage } from "pdf-lib";
import { normaliseRotation } from "@/lib/pdf/geometry";
import type { PagePlan, PageSource } from "@/types/pdf-edit";

/**
 * Rebuild a document to match a page plan: reordered, rotated, with pages
 * dropped, duplicated, left blank, or lifted out of another PDF.
 *
 * This produces a NEW document rather than mutating the original, because
 * there is no reorder primitive in pdf-lib - `removePage` plus `insertPage`
 * on a live document invalidates indices as you go, which is precisely the
 * class of bug a declarative plan exists to avoid.
 *
 * The cost of a rebuild is that the AcroForm, outlines and link annotations
 * do not come across. That is why the caller checks whether the plan changes
 * anything at all and skips this entirely when it does not, and why form
 * values are written BEFORE this runs.
 */

export type PagePlanInput = {
  plan: PagePlan;
  /** Sources numbered after the original document's own pages. */
  extra?: PageSource[];
  /** Raw bytes of each imported document, keyed as `PageSource.doc`. */
  imports?: Record<string, Uint8Array>;
};

/** A4 at 72dpi. What a blank page is, unless an existing page sets the size. */
const DEFAULT_PAGE = { width: 595.28, height: 841.89 };

export type PagePlanResult = { document: PDFDocument; warnings: string[] };

export async function applyPagePlan(
  source: PDFDocument,
  input: PagePlan | PagePlanInput,
): Promise<PagePlanResult> {
  const { plan, extra = [], imports = {} } = Array.isArray(input)
    ? { plan: input, extra: [], imports: {} }
    : input;

  const output = await PDFDocument.create();
  const count = source.getPageCount();

  const wanted = plan.filter(
    (entry) => entry.source >= 0 && entry.source < count + extra.length,
  );
  if (wanted.length === 0) throw new Error("errors.noPagesLeft");

  /*
   * Every page copied FROM THE ORIGINAL in one `copyPages` call, not one per
   * page: each call re-walks the source document's object graph, and a
   * 300-page reorder done page by page is visibly slower for no benefit.
   * Duplicates are fine - the same index twice yields two independent copies.
   */
  const fromOriginal = wanted.filter((entry) => entry.source < count);
  const originals = await output.copyPages(
    source,
    fromOriginal.map((entry) => entry.source),
  );
  const originalQueue = originals.slice();

  // Imported documents are parsed once each, however many of their pages are
  // used, and only if a page actually references them.
  const loaded = new Map<string, PDFDocument>();
  const importedDoc = async (id: string): Promise<PDFDocument | null> => {
    const already = loaded.get(id);
    if (already) return already;

    const bytes = imports[id];
    if (!bytes) return null;
    try {
      const parsed = await PDFDocument.load(bytes, { updateMetadata: false });
      loaded.set(id, parsed);
      return parsed;
    } catch {
      return null;
    }
  };

  const warnings: string[] = [];

  for (const entry of wanted) {
    let page: PDFPage | undefined;

    if (entry.source < count) {
      page = originalQueue.shift();
    } else {
      const descriptor = extra[entry.source - count];
      if (!descriptor) continue;

      if (descriptor.kind === "blank") {
        page = output.addPage([descriptor.width, descriptor.height]);
        // `addPage` already appended it; rotate and move on.
        applyRotation(page, entry.rotate);
        continue;
      }

      const from = await importedDoc(descriptor.doc);
      if (!from || descriptor.page < 0 || descriptor.page >= from.getPageCount()) {
        warnings.push("warnings.importedPageMissing");
        continue;
      }
      [page] = await output.copyPages(from, [descriptor.page]);
    }

    if (!page) continue;
    applyRotation(page, entry.rotate);
    output.addPage(page);
  }

  if (output.getPageCount() === 0) throw new Error("errors.noPagesLeft");
  return { document: output, warnings };
}

/**
 * The plan's rotation is RELATIVE: a page that already shipped sideways and
 * was then turned once by the user ends up at 180, not at 90.
 */
function applyRotation(page: PDFPage, by: number) {
  const existing = normaliseRotation(page.getRotation().angle);
  page.setRotation(degrees(normaliseRotation(existing + by)));
}

/** The size a new blank page should be: matching the document it joins. */
export function blankPageSize(
  first: { width: number; height: number } | undefined,
): { width: number; height: number } {
  if (!first || first.width <= 0 || first.height <= 0) return DEFAULT_PAGE;
  return { width: first.width, height: first.height };
}

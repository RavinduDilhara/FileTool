import { degrees, PDFDocument } from "pdf-lib";
import { normaliseRotation } from "@/lib/pdf/geometry";
import type { PagePlan } from "@/types/pdf-edit";

/**
 * Rebuild a document to match a page plan: reordered, rotated, with pages
 * dropped or duplicated.
 *
 * This produces a NEW document rather than mutating the original, because
 * there is no reorder primitive in pdf-lib - `removePage` plus `insertPage`
 * on a live document invalidates indices as you go, which is precisely the
 * class of bug a declarative plan exists to avoid.
 *
 * The cost of a rebuild is that the AcroForm, outlines and link annotations
 * do not come across. That is why the caller is expected to check
 * `isIdentityPlan` first and skip this entirely for a document whose pages
 * were never touched, and why form values are written BEFORE this runs.
 */
export async function applyPagePlan(
  source: PDFDocument,
  plan: PagePlan,
): Promise<PDFDocument> {
  const output = await PDFDocument.create();

  const count = source.getPageCount();
  const wanted = plan.filter((entry) => entry.source >= 0 && entry.source < count);
  if (wanted.length === 0) throw new Error("errors.noPagesLeft");

  /*
   * One `copyPages` call for the whole plan, not one per page: each call
   * re-walks the source document's object graph, and a 300-page reorder done
   * page by page is visibly slower for no benefit. Duplicates are fine - the
   * same source index twice yields two independent copies.
   */
  const copies = await output.copyPages(
    source,
    wanted.map((entry) => entry.source),
  );

  for (const [index, entry] of wanted.entries()) {
    const page = copies[index];
    if (!page) continue;
    // The plan's rotation is RELATIVE: a page that already shipped sideways
    // and was then turned once by the user ends up at 180, not at 90.
    const existing = normaliseRotation(page.getRotation().angle);
    page.setRotation(degrees(normaliseRotation(existing + entry.rotate)));
    output.addPage(page);
  }

  return output;
}

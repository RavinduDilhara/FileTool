import type { EditorDoc } from "@/lib/pdf/editor-state";
import { describeSource } from "@/lib/pdf/editor-state";
import type { PageSize, PdfSource } from "./use-pdf-doc";

/**
 * What to draw for one entry in the page plan.
 *
 * The plan numbers added pages as a continuation of the original's, which
 * keeps every reorder, rotate and annotation rule free of special cases. The
 * price is exactly this function: one place that turns a source number back
 * into a document and a page, so the rail and the stage never have to know
 * whether they are looking at the original file, a second one the user
 * inserted, or a sheet that does not exist yet.
 */
export type ResolvedPage =
  | { kind: "render"; source: PdfSource; page: number; size: PageSize }
  | { kind: "blank"; size: PageSize };

export type PageResolver = (source: number) => ResolvedPage | null;

/** A4 at 72dpi, for a blank page whose size could not be determined. */
const FALLBACK: PageSize = { width: 595.28, height: 841.89 };

export function makeResolver(
  doc: EditorDoc,
  original: PdfSource,
  imports: Record<string, PdfSource>,
): PageResolver {
  return (source: number) => {
    const described = describeSource(doc, source, original.pageCount);
    if (!described) return null;

    if (described.kind === "original") {
      return {
        kind: "render",
        source: original,
        page: described.page,
        size: original.sizes[described.page] ?? FALLBACK,
      };
    }

    if (described.kind === "blank") {
      return {
        kind: "blank",
        size: { width: described.width, height: described.height },
      };
    }

    const from = imports[described.doc];
    // The document is still opening, or failed to. Showing a blank sheet of
    // the right shape beats an empty gap that shifts when it arrives.
    if (!from) return { kind: "blank", size: original.sizes[0] ?? FALLBACK };

    return {
      kind: "render",
      source: from,
      page: described.page,
      size: from.sizes[described.page] ?? FALLBACK,
    };
  };
}

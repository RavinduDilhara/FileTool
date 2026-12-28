import { defineProcessor, throwIfAborted, type Processor } from "@/types/processor";
import { fillFormIn, loadForEditing } from "@/lib/pdf/forms";
import { applyOverlay } from "@/lib/pdf/overlay";
import { applyPagePlan } from "@/lib/pdf/pages";
import { isIdentityPlan } from "@/lib/pdf/editor-state";
import type { EditPdfOptions } from "@/types/pdf-edit";

/**
 * The all-in-one PDF editor's export.
 *
 * One processor rather than three, because the three steps are not
 * independent and their ORDER is the whole correctness argument:
 *
 *   1. fill the AcroForm, because
 *   2. the overlay is addressed by ORIGINAL page index, and
 *   3. rebuilding the document for a page plan discards the AcroForm and
 *      renumbers the pages.
 *
 * Run in any other order and filled fields vanish, or a signature lands on
 * whichever page happened to be dragged into its old slot. Dispatching three
 * separate processors from the UI would have put that ordering in the caller,
 * where nothing enforces it.
 *
 * Note this is still a VISUAL edit: it draws on the page, it does not certify
 * the document, and it cannot retype text that is already there.
 */
const editPdf: Processor<EditPdfOptions> = defineProcessor<EditPdfOptions>({
  id: "editPdf",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 200 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    const file = files[0];
    if (!file) throw new Error("errors.noFileSelected");

    const items = options.items ?? [];
    const values = options.values ?? {};
    const flatten = options.flatten === true;
    const plan = options.pages;

    onProgress({ fraction: 0.05, stepKey: "progress.readingFile" });
    const bytes = new Uint8Array(await file.arrayBuffer());
    throwIfAborted(signal);

    let doc = await loadForEditing(bytes);
    const pageCount = doc.getPageCount();
    throwIfAborted(signal);

    const warnings: string[] = [];

    if (Object.keys(values).length > 0 || flatten) {
      onProgress({ fraction: 0.2, stepKey: "progress.fillingFields" });
      warnings.push(...fillFormIn(doc, values, flatten));
      throwIfAborted(signal);
    }

    if (items.length > 0) {
      const overlay = await applyOverlay(doc, items, (fraction) => {
        onProgress({
          fraction: 0.3 + fraction * 0.45,
          stepKey: "progress.placingItems",
        });
      });
      warnings.push(...overlay.warnings);
      throwIfAborted(signal);

      /*
       * Say it plainly, every time. Replacing text paints over the original
       * run - the glyphs underneath are still in the content stream, still
       * selectable, still found by a text search. That is fine for fixing a
       * typo and completely wrong for hiding a salary or an address, and a
       * user who assumes otherwise has no way to discover the difference
       * from looking at the result.
       */
      if (items.some((item) => item.kind === "replace")) {
        warnings.push("warnings.replacedTextStillInFile");
      }
    }

    if (plan && plan.length > 0 && !isIdentityPlan(plan, pageCount)) {
      onProgress({ fraction: 0.8, stepKey: "progress.arrangingPages" });
      // Only now, and only when it actually changes something: the rebuild
      // costs the document its form and its links.
      doc = await applyPagePlan(doc, plan);
      if (Object.keys(values).length > 0 && !flatten) {
        warnings.push("warnings.formLostOnReorder");
      }
      throwIfAborted(signal);
    }

    onProgress({ fraction: 0.9, stepKey: "progress.writingOutput" });
    const data = await doc.save({ useObjectStreams: true });
    onProgress({ fraction: 1 });

    return {
      files: [
        {
          name: file.name.replace(/\.pdf$/i, "") + ".edited.pdf",
          mime: "application/pdf",
          data,
        },
      ],
      warnings,
    };
  },
});

export default editPdf;

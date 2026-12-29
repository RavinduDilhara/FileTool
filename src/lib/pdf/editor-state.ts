/**
 * The editor's document state, and every operation on it.
 *
 * Pure: no React, no pdf-lib, no DOM. That is what lets undo/redo be a stack
 * of plain values rather than a pile of inverse operations, and what lets the
 * page-reordering and item arithmetic be unit-tested in Node instead of only
 * by dragging something in a browser and looking at it.
 */

import type {
  EditPdfOptions,
  FormValues,
  OverlayItem,
  PagePlan,
  PagePlanEntry,
  PageSource,
} from "@/types/pdf-edit";

export type EditorDoc = {
  /** One entry per OUTPUT page. See `PagePlan`. */
  pages: PagePlan;
  /** Pages added to the document: blank sheets, or pages from another PDF. */
  extra: PageSource[];
  /** Addressed by SOURCE page index, not by position in `pages`. */
  items: OverlayItem[];
  values: FormValues;
  flatten: boolean;
  /** Bytes of each imported document, keyed as `PageSource.doc`. */
  imports: Record<string, Uint8Array>;
};

export function emptyDoc(pageCount: number): EditorDoc {
  return {
    pages: identityPlan(pageCount),
    extra: [],
    items: [],
    values: {},
    flatten: false,
    imports: {},
  };
}

export function identityPlan(pageCount: number): PagePlan {
  return Array.from({ length: pageCount }, (_, source) => ({
    source,
    rotate: 0 as const,
  }));
}

/**
 * Is the plan a no-op?
 *
 * Worth asking, because rebuilding the document to apply a plan means copying
 * pages into a fresh `PDFDocument`, and that drops the AcroForm, outlines and
 * link annotations. A document whose pages were never touched should come out
 * the other side with all of them intact, so the processor skips the rebuild
 * entirely when this is true.
 */
export function isIdentityPlan(plan: PagePlan, pageCount: number): boolean {
  return (
    plan.length === pageCount &&
    plan.every((entry, index) => entry.source === index && entry.rotate === 0)
  );
}

/** Move the page at `from` so that it sits at `to`. */
export function movePage(plan: PagePlan, from: number, to: number): PagePlan {
  const entry = plan[from];
  if (!entry || from === to) return plan;

  const next = plan.slice();
  next.splice(from, 1);
  // `to` is an index in the ORIGINAL array, so clamp against the shortened
  // one - dragging the last page to the end must not append past it.
  next.splice(Math.min(Math.max(to, 0), next.length), 0, entry);
  return next;
}

/** Delete an output page. The last remaining page is never removed. */
export function deletePage(plan: PagePlan, index: number): PagePlan {
  if (plan.length <= 1 || index < 0 || index >= plan.length) return plan;
  return plan.filter((_, i) => i !== index);
}

/** Insert a second copy of an output page directly after it. */
export function duplicatePage(plan: PagePlan, index: number): PagePlan {
  const entry = plan[index];
  if (!entry) return plan;
  const next = plan.slice();
  next.splice(index + 1, 0, { ...entry });
  return next;
}

/** Turn one output page by a quarter turn, clockwise for a positive `by`. */
export function rotatePage(plan: PagePlan, index: number, by: number): PagePlan {
  const entry = plan[index];
  if (!entry) return plan;

  const turned = (((entry.rotate + by) % 360) + 360) % 360;
  const next = plan.slice();
  next[index] = { ...entry, rotate: turned as PagePlanEntry["rotate"] };
  return next;
}

/** Which source pages survive into the output, in output order. */
export function sourcePages(plan: PagePlan): number[] {
  return plan.map((entry) => entry.source);
}

/**
 * Append a page that is not in the original document, after `after`.
 *
 * The new source is numbered as a continuation of the original's pages, so
 * every existing operation - move, rotate, duplicate, delete, and the
 * annotation addressing - works on it with no special case at all.
 */
export function addSource(
  doc: EditorDoc,
  source: PageSource,
  pageCount: number,
  after: number,
): EditorDoc {
  const index = pageCount + doc.extra.length;
  const pages = doc.pages.slice();
  pages.splice(
    Math.min(Math.max(after + 1, 0), pages.length),
    0,
    { source: index, rotate: 0 },
  );

  return { ...doc, extra: [...doc.extra, source], pages };
}

/** Register an imported document's bytes under a fresh key. */
export function addImport(
  doc: EditorDoc,
  id: string,
  bytes: Uint8Array,
): EditorDoc {
  return { ...doc, imports: { ...doc.imports, [id]: bytes } };
}

/** What a source index refers to: an original page, or an added one. */
export function describeSource(
  doc: EditorDoc,
  source: number,
  pageCount: number,
): PageSource | { kind: "original"; page: number } | null {
  if (source < 0) return null;
  if (source < pageCount) return { kind: "original", page: source };
  return doc.extra[source - pageCount] ?? null;
}

/**
 * Drop items whose original page is no longer in the output.
 *
 * Not done eagerly when a page is deleted: undoing the delete has to bring
 * the annotations back with it, and the cheapest way to guarantee that is to
 * leave them alone until export.
 */
export function visibleItems(doc: EditorDoc): OverlayItem[] {
  const kept = new Set(sourcePages(doc.pages));
  return doc.items.filter((item) => kept.has(item.page));
}

/** Everything placed on one original page, in paint order. */
export function itemsOnPage(doc: EditorDoc, page: number): OverlayItem[] {
  return doc.items.filter((item) => item.page === page);
}

export function addItem(doc: EditorDoc, item: OverlayItem): EditorDoc {
  return { ...doc, items: [...doc.items, item] };
}

export function updateItem(
  doc: EditorDoc,
  id: string,
  patch: Partial<OverlayItem>,
): EditorDoc {
  return {
    ...doc,
    items: doc.items.map((item) =>
      item.id === id ? ({ ...item, ...patch } as OverlayItem) : item,
    ),
  };
}

export function removeItem(doc: EditorDoc, id: string): EditorDoc {
  return { ...doc, items: doc.items.filter((item) => item.id !== id) };
}

/** Send an item to the front of the paint order, so it sits on top. */
export function bringToFront(doc: EditorDoc, id: string): EditorDoc {
  const item = doc.items.find((candidate) => candidate.id === id);
  if (!item) return doc;
  return {
    ...doc,
    items: [...doc.items.filter((candidate) => candidate.id !== id), item],
  };
}

export function setValue(
  doc: EditorDoc,
  name: string,
  value: FormValues[string],
): EditorDoc {
  return { ...doc, values: { ...doc.values, [name]: value } };
}

/** Is there anything at all to export? */
export function isDirty(doc: EditorDoc, pageCount: number): boolean {
  return (
    doc.items.length > 0 ||
    Object.keys(doc.values).length > 0 ||
    doc.flatten ||
    doc.extra.length > 0 ||
    !isIdentityPlan(doc.pages, pageCount)
  );
}

/**
 * The payload handed to the `editPdf` processor.
 *
 * An identity plan is sent as `undefined` rather than as a list that happens
 * to be in order: the processor treats a missing plan as "do not rebuild the
 * document", which is what preserves forms and links.
 */
export function toOptions(doc: EditorDoc, pageCount: number): EditPdfOptions {
  const untouched =
    doc.extra.length === 0 && isIdentityPlan(doc.pages, pageCount);

  return {
    values: doc.values,
    flatten: doc.flatten,
    items: exportItems(doc),
    ...(untouched
      ? {}
      : { pages: doc.pages, extra: doc.extra, imports: doc.imports }),
  };
}

/**
 * Annotations addressed by OUTPUT page rather than by source page.
 *
 * The editor stores an item against the page it was placed on, which is what
 * stops a reorder from dragging someone's signature onto a different page.
 * The processor, though, stamps the document it has just rebuilt - so the
 * translation has to happen somewhere, and here is the only place that knows
 * both the plan and the items.
 *
 * A page that was duplicated emits its annotations once per copy, so the two
 * copies look alike. An item whose page was deleted emits nothing, which is
 * how a deleted page's annotations disappear from the export while staying
 * in the undo history.
 */
export function exportItems(doc: EditorDoc): OverlayItem[] {
  const out: OverlayItem[] = [];

  for (const [output, entry] of doc.pages.entries()) {
    for (const item of doc.items) {
      if (item.page !== entry.source) continue;
      // Ids have to stay distinct across copies; nothing downstream reads
      // them, but a duplicated id in a payload is a trap for whatever does.
      out.push({ ...item, id: `${item.id}@${output}`, page: output });
    }
  }

  return out;
}

/* ------------------------------------------------------------------ */
/* Undo / redo                                                         */
/* ------------------------------------------------------------------ */

export type History<T> = { past: T[]; present: T; future: T[] };

/** Deep enough that a long session is covered, bounded so it cannot grow. */
export const HISTORY_LIMIT = 60;

export function initHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

/**
 * Record a new present.
 *
 * Returns the SAME object when nothing changed, so a drag that ends where it
 * started does not fill the undo stack with identical entries.
 */
export function commit<T>(history: History<T>, next: T): History<T> {
  if (next === history.present) return history;
  return {
    past: [...history.past, history.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
  };
}

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redo<T>(history: History<T>): History<T> {
  const next = history.future[0];
  if (next === undefined) return history;
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

export const canUndo = <T,>(history: History<T>): boolean =>
  history.past.length > 0;
export const canRedo = <T,>(history: History<T>): boolean =>
  history.future.length > 0;

/**
 * Push a known earlier state onto the past, keeping the current present.
 *
 * What a drag needs: it writes on every pointer move but must cost exactly
 * one undo step, so the snapshot taken on pointer-down is committed when the
 * pointer comes up. `commit` cannot do this - it pushes whatever the present
 * happened to be, which by then is the END of the gesture.
 */
export function commitFrom<T>(history: History<T>, before: T): History<T> {
  if (before === history.present) return history;
  return {
    past: [...history.past, before].slice(-HISTORY_LIMIT),
    present: history.present,
    future: [],
  };
}

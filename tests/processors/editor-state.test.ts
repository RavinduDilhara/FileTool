import { describe, expect, it } from "vitest";
import {
  addItem,
  bringToFront,
  canRedo,
  canUndo,
  commit,
  commitFrom,
  deletePage,
  duplicatePage,
  emptyDoc,
  HISTORY_LIMIT,
  identityPlan,
  initHistory,
  isDirty,
  isIdentityPlan,
  itemsOnPage,
  movePage,
  redo,
  removeItem,
  rotatePage,
  setValue,
  sourcePages,
  toOptions,
  undo,
  updateItem,
  visibleItems,
  type EditorDoc,
} from "@/lib/pdf/editor-state";
import type { OverlayItem } from "@/types/pdf-edit";

function text(id: string, page: number): OverlayItem {
  return {
    id,
    page,
    kind: "text",
    text: id,
    size: 12,
    color: "#000000",
    x: 0.1,
    y: 0.1,
    width: 0.2,
    height: 0.05,
  };
}

describe("page plans", () => {
  it("starts as the identity", () => {
    const plan = identityPlan(3);
    expect(sourcePages(plan)).toEqual([0, 1, 2]);
    expect(isIdentityPlan(plan, 3)).toBe(true);
  });

  it("is not the identity once a page is rotated, reordered or dropped", () => {
    expect(isIdentityPlan(rotatePage(identityPlan(3), 1, 90), 3)).toBe(false);
    expect(isIdentityPlan(movePage(identityPlan(3), 0, 2), 3)).toBe(false);
    expect(isIdentityPlan(deletePage(identityPlan(3), 1), 3)).toBe(false);
  });

  it("moves a page forwards and backwards", () => {
    expect(sourcePages(movePage(identityPlan(4), 0, 2))).toEqual([1, 2, 0, 3]);
    expect(sourcePages(movePage(identityPlan(4), 3, 0))).toEqual([3, 0, 1, 2]);
  });

  it("leaves the plan alone when a page is moved onto itself", () => {
    const plan = identityPlan(3);
    expect(movePage(plan, 1, 1)).toBe(plan);
  });

  it("clamps a move past the end rather than appending twice", () => {
    expect(sourcePages(movePage(identityPlan(3), 0, 99))).toEqual([1, 2, 0]);
  });

  it("refuses to delete the last page", () => {
    const single = identityPlan(1);
    expect(deletePage(single, 0)).toBe(single);
  });

  it("duplicates a page in place", () => {
    expect(sourcePages(duplicatePage(identityPlan(2), 0))).toEqual([0, 0, 1]);
  });

  it("accumulates rotation a quarter turn at a time, wrapping at a full turn", () => {
    let plan = identityPlan(1);
    for (const expected of [90, 180, 270, 0]) {
      plan = rotatePage(plan, 0, 90);
      expect(plan[0]?.rotate).toBe(expected);
    }
  });

  it("rotates backwards past zero", () => {
    expect(rotatePage(identityPlan(1), 0, -90)[0]?.rotate).toBe(270);
  });
});

describe("items", () => {
  const base: EditorDoc = {
    ...emptyDoc(3),
    items: [text("a", 0), text("b", 1), text("c", 0)],
  };

  it("finds what is on one original page, in paint order", () => {
    expect(itemsOnPage(base, 0).map((item) => item.id)).toEqual(["a", "c"]);
  });

  it("patches one item and leaves the rest identical", () => {
    const next = updateItem(base, "b", { x: 0.5 });
    expect(next.items[1]?.x).toBe(0.5);
    expect(next.items[0]).toBe(base.items[0]);
  });

  it("brings an item to the end of the paint order", () => {
    expect(bringToFront(base, "a").items.map((item) => item.id)).toEqual([
      "b",
      "c",
      "a",
    ]);
  });

  it("adds and removes", () => {
    const added = addItem(base, text("d", 2));
    expect(added.items).toHaveLength(4);
    expect(removeItem(added, "d").items).toHaveLength(3);
  });

  /*
   * The point of addressing items by ORIGINAL page: deleting page 1 must take
   * its annotation out of the export without touching the ones on page 0, and
   * without renumbering anything.
   */
  it("hides items whose page is no longer in the output", () => {
    const trimmed: EditorDoc = { ...base, pages: deletePage(base.pages, 1) };
    expect(visibleItems(trimmed).map((item) => item.id)).toEqual(["a", "c"]);
    // Still present in the document, so undoing the delete restores them.
    expect(trimmed.items).toHaveLength(3);
  });

  it("keeps an item that is on a duplicated page", () => {
    const twice: EditorDoc = { ...base, pages: duplicatePage(base.pages, 0) };
    expect(visibleItems(twice).map((item) => item.id)).toEqual(["a", "b", "c"]);
  });
});

describe("toOptions", () => {
  it("omits an untouched page plan, so the processor keeps the form", () => {
    expect(toOptions(emptyDoc(4), 4).pages).toBeUndefined();
  });

  it("sends the plan once a page has moved", () => {
    const doc = { ...emptyDoc(4), pages: movePage(identityPlan(4), 0, 1) };
    expect(sourcePages(toOptions(doc, 4).pages ?? [])).toEqual([1, 0, 2, 3]);
  });

  it("sends only the items that survive into the output", () => {
    const doc: EditorDoc = {
      ...emptyDoc(2),
      items: [text("a", 0), text("b", 1)],
      pages: deletePage(identityPlan(2), 1),
    };
    expect(toOptions(doc, 2).items?.map((item) => item.id)).toEqual(["a"]);
  });
});

describe("isDirty", () => {
  it("is false for an untouched document", () => {
    expect(isDirty(emptyDoc(3), 3)).toBe(false);
  });

  it.each([
    ["an item", (doc: EditorDoc) => addItem(doc, text("a", 0))],
    ["a form value", (doc: EditorDoc) => setValue(doc, "name", "Ada")],
    ["flattening", (doc: EditorDoc) => ({ ...doc, flatten: true })],
    ["a page move", (doc: EditorDoc) => ({ ...doc, pages: movePage(doc.pages, 0, 1) })],
  ])("is true after %s", (_label, change) => {
    expect(isDirty(change(emptyDoc(3)), 3)).toBe(true);
  });
});

describe("history", () => {
  it("starts empty in both directions", () => {
    const history = initHistory(emptyDoc(1));
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);
  });

  it("walks back and forward across commits", () => {
    const start = emptyDoc(1);
    let history = initHistory(start);
    history = commit(history, addItem(start, text("a", 0)));
    history = commit(history, addItem(history.present, text("b", 0)));

    expect(history.present.items).toHaveLength(2);
    history = undo(history);
    expect(history.present.items).toHaveLength(1);
    history = undo(history);
    expect(history.present).toBe(start);
    history = redo(history);
    expect(history.present.items).toHaveLength(1);
  });

  it("ignores a commit that changes nothing", () => {
    const history = initHistory(emptyDoc(1));
    expect(commit(history, history.present)).toBe(history);
  });

  it("discards the redo stack once a new edit lands", () => {
    const start = emptyDoc(1);
    let history = commit(initHistory(start), addItem(start, text("a", 0)));
    history = undo(history);
    expect(canRedo(history)).toBe(true);
    history = commit(history, addItem(history.present, text("b", 0)));
    expect(canRedo(history)).toBe(false);
  });

  it("is a no-op at either end", () => {
    const history = initHistory(emptyDoc(1));
    expect(undo(history)).toBe(history);
    expect(redo(history)).toBe(history);
  });

  it("stays bounded", () => {
    let history = initHistory(emptyDoc(1));
    for (let index = 0; index < HISTORY_LIMIT + 20; index += 1) {
      history = commit(history, addItem(history.present, text(`i${index}`, 0)));
    }
    expect(history.past).toHaveLength(HISTORY_LIMIT);
  });

  /*
   * What a drag needs. The pointer writes on every move, but pressing undo
   * once has to put the item back where it started - not walk it back one
   * pointermove at a time.
   */
  it("records a whole gesture as one step", () => {
    const start = { ...emptyDoc(1), items: [text("a", 0)] };
    let history = initHistory(start);

    for (const x of [0.2, 0.3, 0.4, 0.5]) {
      history = { ...history, present: updateItem(history.present, "a", { x }) };
    }
    history = commitFrom(history, start);

    expect(history.past).toHaveLength(1);
    expect(history.present.items[0]?.x).toBe(0.5);
    expect(undo(history).present.items[0]?.x).toBe(0.1);
  });

  it("does not record a gesture that ended where it began", () => {
    const history = initHistory(emptyDoc(1));
    expect(commitFrom(history, history.present)).toBe(history);
  });
});

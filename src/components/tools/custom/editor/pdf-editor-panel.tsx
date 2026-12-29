"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useDynamicTranslations } from "@/i18n/dynamic";
import { cn } from "@/lib/utils";
import { normaliseRotation } from "@/lib/pdf/geometry";
import {
  addImport,
  addItem,
  addSource,
  bringToFront,
  canRedo,
  canUndo,
  commit,
  commitFrom,
  deletePage,
  duplicatePage,
  emptyDoc,
  identityPlan,
  initHistory,
  itemsOnPage,
  movePage,
  redo,
  removeItem,
  rotatePage,
  setValue,
  toOptions,
  undo,
  updateItem,
  type EditorDoc,
  type History,
} from "@/lib/pdf/editor-state";
import { blankPageSize } from "@/lib/pdf/pages";
import type { FormValues, OverlayItem } from "@/types/pdf-edit";
import { SignaturePad, type SignatureBitmap } from "../signature-pad";
import type { CustomPanelProps } from "../index";
import { EditorToolbar, type ToolbarLabels } from "./editor-toolbar";
import { FormTab } from "./form-tab";
import { Inspector, type InspectorLabels } from "./inspector";
import { PageRail } from "./page-rail";
import { PageStage } from "./page-stage";
import {
  DEFAULT_PALETTE,
  HIGHLIGHT_SWATCHES,
  itemFromImage,
  type EditorMode,
  type Palette,
} from "./model";
import { makeResolver } from "./resolve-page";
import { useImportedPdfs, usePdfDoc } from "./use-pdf-doc";
import { AddPagesMenu } from "./add-pages-menu";
import { SearchBar } from "./search-bar";
import type { ItemGesture } from "./placed-item";

/**
 * The all-in-one PDF editor.
 *
 * Everything the single-purpose PDF tools do to a document's SURFACE - fill a
 * form, sign it, annotate it, reorder its pages - in one view, over one
 * document, with one undo history and one export. It is the `customUi` panel
 * for the `pdf-editor` tool, so it reuses the uploader, the worker dispatch,
 * progress, cancellation and download unchanged; only the middle is new.
 *
 * Two invariants hold the whole thing together:
 *
 *   - Every annotation is addressed by its ORIGINAL page index and stored in
 *     normalised page coordinates. Reordering pages therefore cannot move an
 *     annotation, and neither can a zoom, a rotation or a different screen.
 *   - The document state is one plain value. Undo is a stack of those values,
 *     not a pile of inverse operations - which is why undoing a page delete
 *     brings its annotations back with it.
 */
export function PdfEditorPanel({
  file,
  disabled,
  setOption,
}: CustomPanelProps) {
  const t = useDynamicTranslations();
  const pdf = usePdfDoc(file);

  const [history, setHistory] = useState<History<EditorDoc>>(() =>
    initHistory(emptyDoc(0)),
  );
  const [planIndex, setPlanIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<EditorMode>("select");
  const [palette, setPalette] = useState<Palette>(DEFAULT_PALETTE);
  const [zoom, setZoom] = useState(1);
  const [tab, setTab] = useState<"annotate" | "form">("annotate");
  const [signing, setSigning] = useState(false);
  const [signature, setSignature] = useState<SignatureBitmap | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const imports = useImportedPdfs();

  /*
   * The page plan is seeded from the document by DERIVING it, not by setting
   * state in an effect once the page count arrives. A synchronous setState in
   * an effect costs a cascading render and leaves one frame in which the rail
   * is empty; deriving it means the plan exists the moment pdf.js reports a
   * page count.
   */
  const seed = useCallback(
    (present: EditorDoc): EditorDoc =>
      present.pages.length > 0 || pdf.pageCount === 0
        ? present
        : { ...present, pages: identityPlan(pdf.pageCount) },
    [pdf.pageCount],
  );

  const doc: EditorDoc = useMemo(() => seed(history.present), [history.present, seed]);

  /** Mirror the document into the run options the processor will receive. */
  useEffect(() => {
    const options = toOptions(doc, pdf.pageCount);
    setOption("items", options.items);
    setOption("values", options.values);
    setOption("flatten", options.flatten);
    setOption("pages", options.pages);
    setOption("extra", options.extra);
    setOption("imports", options.imports);
  }, [doc, pdf.pageCount, setOption]);

  /** An undoable change. */
  const apply = useCallback(
    (next: (current: EditorDoc) => EditorDoc) => {
      setHistory((current) => commit(current, next(seed(current.present))));
    },
    [seed],
  );

  /*
   * A drag writes on every pointer move but must cost exactly ONE undo step,
   * so the pre-drag snapshot is taken on pointer-down and pushed onto the
   * past when the pointer comes up. Doing it the other way round - committing
   * each move - makes undo useless, because twenty presses only walk back
   * across one gesture.
   */
  const gestureStart = useRef<EditorDoc | null>(null);

  const gestureFor = useCallback(
    (id: string): ItemGesture => ({
      onBegin: () => {
        setHistory((current) => {
          gestureStart.current = seed(current.present);
          return current;
        });
      },
      onChange: (patch) =>
        setHistory((current) => ({
          ...current,
          present: updateItem(seed(current.present), id, patch),
        })),
      onEnd: () => {
        const before = gestureStart.current;
        gestureStart.current = null;
        if (before) setHistory((current) => commitFrom(current, before));
      },
    }),
    [seed],
  );

  const plan = doc.pages;
  const entry = plan[Math.min(planIndex, Math.max(plan.length - 1, 0))];
  const sourcePage = entry?.source ?? 0;
  const rotation = normaliseRotation(entry?.rotate ?? 0);
  const pageItems = itemsOnPage(doc, sourcePage);
  const selected = doc.items.find((item) => item.id === selectedId);

  /*
   * One place that turns a source number into "this document, that page".
   * Everything downstream - the rail, the stage, the text search - draws
   * through it, so none of them has to know whether a page came from the
   * original file, a second one the user inserted, or nowhere at all.
   */
  const resolve = useMemo(
    () => makeResolver(doc, pdf, imports.sources),
    [doc, pdf, imports.sources],
  );
  const current = resolve(sourcePage);
  const pageAspect =
    current && current.size.height > 0
      ? current.size.width / current.size.height
      : 1;

  /* ---- actions ---------------------------------------------------- */

  /*
   * Switching to the highlighter swaps the ink colour for a pale one, and
   * switching away swaps it back. A highlighter loaded with the pen's red is
   * useless - it blots out the text it is meant to emphasise - and expecting
   * the user to notice the swatch row changed underneath them is worse.
   */
  function chooseMode(next: EditorMode) {
    setMode(next);
    setPalette((current) => {
      const pale = (HIGHLIGHT_SWATCHES as readonly string[]).includes(current.color);
      if (next === "highlight" && !pale) return { ...current, color: "#fde047" };
      if (next !== "highlight" && pale) return { ...current, color: DEFAULT_PALETTE.color };
      return current;
    });
  }

  const create = (item: OverlayItem) => {
    apply((current) => addItem(current, item));
    setSelectedId(item.id);
    // Drop back to select so the thing just placed can be nudged. Staying in
    // the drawing mode means the next click to adjust it creates another one.
    setMode("select");
  };

  const placeSignature = () => {
    if (!signature) return;
    create(itemFromImage(signature.data, signature, sourcePage, pageAspect));
    setSigning(false);
  };

  async function placeImage(picked: File) {
    const data = new Uint8Array(await picked.arrayBuffer());
    try {
      const bitmap = await createImageBitmap(new Blob([data as BlobPart]));
      create(itemFromImage(data, bitmap, sourcePage, pageAspect));
      bitmap.close();
    } catch {
      // An unreadable picture should not take the editor down with it.
      create(itemFromImage(data, { width: 4, height: 3 }, sourcePage, pageAspect));
    }
  }

  /* ---- adding pages ------------------------------------------------ */

  function addBlankPage() {
    const size = blankPageSize(pdf.sizes[0]);
    apply((at) => addSource(at, { kind: "blank", ...size }, pdf.pageCount, planIndex));
    setPlanIndex(planIndex + 1);
  }

  /**
   * Insert every page of another PDF after the current one.
   *
   * The file is opened twice over: once with pdf.js so its pages can be drawn
   * in the rail and on the stage, and once as raw bytes that travel to the
   * worker on export. Re-reading it at export time is not an option - the
   * worker has no access to the user's disk, and a `File` handle can go stale
   * if the file changes underneath the page.
   */
  async function insertPages(picked: File) {
    const id = `imp-${Date.now().toString(36)}`;
    const bytes = new Uint8Array(await picked.arrayBuffer());

    // The page count has to come from the returned handle: `imports.sources`
    // will not carry this document until the next render.
    const opened = await imports.open(id, picked);

    apply((at) => {
      let next = addImport(at, id, bytes);
      for (let page = 0; page < opened.pageCount; page += 1) {
        next = addSource(
          next,
          { kind: "import", doc: id, page },
          pdf.pageCount,
          planIndex + page,
        );
      }
      return next;
    });
    setPlanIndex(planIndex + 1);
  }

  const seedValues = useCallback(
    (values: FormValues) =>
      setHistory((current) => ({
        ...current,
        // Seeding is the document's own content, not an edit: it must not be
        // undoable, or the first undo would blank every field.
        present: { ...seed(current.present), values },
      })),
    [seed],
  );

  /*
   * Keyboard shortcuts.
   *
   * Bound on the window rather than on a focusable wrapper: the thing the
   * user is looking at is a canvas, which takes no focus, and requiring a
   * click on exactly the right element before Ctrl+Z works is the kind of
   * detail that makes an editor feel broken. Anything typed into an input is
   * left alone - Ctrl+Z inside the URL field has to undo the typing.
   */
  useEffect(() => {
    if (disabled) return;

    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.isContentEditable === true ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "");

      const meta = event.ctrlKey || event.metaKey;

      if (meta && event.key.toLowerCase() === "z" && !typing) {
        event.preventDefault();
        setHistory(event.shiftKey ? redo : undo);
        return;
      }
      if (meta && event.key.toLowerCase() === "y" && !typing) {
        event.preventDefault();
        setHistory(redo);
        return;
      }
      if (event.key === "Escape") {
        setSelectedId(null);
        setMode("select");
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && !typing) {
        setSelectedId((id) => {
          if (id) {
            event.preventDefault();
            apply((at) => removeItem(at, id));
          }
          return null;
        });
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [apply, disabled]);

  /* ---- labels ----------------------------------------------------- */

  const toolbarLabels: ToolbarLabels = {
    select: t("editor.select"),
    editText: t("editor.editText"),
    link: t("editor.link"),
    text: t("editor.addText"),
    note: t("editor.note"),
    stamp: t("editor.stamp"),
    highlight: t("editor.highlight"),
    rect: t("editor.rectangle"),
    ellipse: t("editor.ellipse"),
    draw: t("editor.draw"),
    line: t("editor.line"),
    sign: t("editor.sign"),
    image: t("editor.image"),
    undo: t("editor.undo"),
    redo: t("editor.redo"),
    zoomIn: t("editor.zoomIn"),
    zoomOut: t("editor.zoomOut"),
    colour: t("editor.colour"),
    thickness: t("editor.thickness"),
    fontSize: t("common.fontSize"),
    fill: t("editor.fill"),
    none: t("editor.none"),
  };

  const inspectorLabels: InspectorLabels = {
    text: t("common.text"),
    fontSize: t("common.fontSize"),
    colour: t("editor.colour"),
    font: t("editor.font"),
    bold: t("editor.bold"),
    italic: t("editor.italic"),
    align: t("editor.align"),
    opacity: t("editor.opacity"),
    thickness: t("editor.thickness"),
    fill: t("editor.fill"),
    none: t("editor.none"),
    bringToFront: t("editor.bringToFront"),
    remove: t("common.remove"),
    nothingSelected: t("editor.nothingSelected"),
    background: t("editor.background"),
    revert: t("editor.revert"),
    replacesOriginal: t("editor.replacesOriginal"),
    url: t("editor.url"),
    urlPlaceholder: t("editor.urlPlaceholder"),
    underline: t("editor.underline"),
    urlMissing: t("editor.urlMissing"),
  };

  /* ---- render ----------------------------------------------------- */

  if (pdf.status === "error") {
    return <Alert tone="error">{t(pdf.error ?? "errors.pdfUnreadable")}</Alert>;
  }

  if (pdf.status === "loading") {
    return (
      <p className="flex items-center gap-2 text-sm font-medium text-brand-700">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t("editor.opening")}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Tab active={tab === "annotate"} onClick={() => setTab("annotate")}>
          {t("editor.tabAnnotate")}
        </Tab>
        <Tab active={tab === "form"} onClick={() => setTab("form")}>
          {t("editor.tabForm")}
        </Tab>

        {tab === "annotate" ? (
          <>
            <AddPagesMenu
              disabled={disabled}
              labels={{
                add: t("editor.addPages"),
                blank: t("editor.addBlankPage"),
                fromFile: t("editor.addFromFile"),
              }}
              onBlank={addBlankPage}
              onFile={(picked) => void insertPages(picked)}
            />
            <SearchBar
              plan={plan}
              resolve={resolve}
              labels={{
                search: t("editor.search"),
                placeholder: t("editor.searchPlaceholder"),
                searching: t("editor.searching"),
                results: (position, total) =>
                  t("editor.searchResults", { position, total }),
                none: t("editor.searchNone"),
                previous: t("common.previous"),
                next: t("common.next"),
                close: t("common.close"),
              }}
              onGo={setPlanIndex}
            />
          </>
        ) : null}

        <p className="ml-auto text-xs text-slate-500">
          {t("editor.itemCount", { count: doc.items.length })}
        </p>
      </div>

      {tab === "form" ? (
        <FormTab
          file={file}
          values={doc.values}
          flatten={doc.flatten}
          disabled={disabled}
          onSeed={seedValues}
          onChange={(name, value) =>
            apply((current) => setValue(current, name, value))
          }
          onFlatten={(flatten) => apply((current) => ({ ...current, flatten }))}
        />
      ) : (
        <>
          <EditorToolbar
            mode={mode}
            palette={palette}
            zoom={zoom}
            canUndo={canUndo(history)}
            canRedo={canRedo(history)}
            disabled={disabled}
            labels={toolbarLabels}
            onMode={chooseMode}
            onPalette={(patch) => setPalette((current) => ({ ...current, ...patch }))}
            onZoom={setZoom}
            onUndo={() => setHistory(undo)}
            onRedo={() => setHistory(redo)}
            onSign={() => setSigning((open) => !open)}
            onImage={() => imageInput.current?.click()}
          />

          <input
            ref={imageInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(event) => {
              const picked = event.target.files?.[0];
              // Reset first: picking the same file twice in a row fires no
              // change event otherwise.
              event.target.value = "";
              if (picked) void placeImage(picked);
            }}
          />

          {signing ? (
            <div className="flex flex-col gap-2 rounded-2xl border border-brand-200 bg-brand-50/50 p-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  {t("common.drawSignature")}
                </h3>
                <button
                  type="button"
                  aria-label={t("common.close")}
                  onClick={() => setSigning(false)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-white"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              <SignaturePad onChange={setSignature} disabled={disabled} />
              <Button
                type="button"
                disabled={disabled || !signature}
                onClick={placeSignature}
              >
                {t("common.placeSignature")}
              </Button>
            </div>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px] xl:grid-cols-[150px_minmax(0,1fr)_260px]">
            <div className="order-2 hidden xl:order-1 xl:block">
              <PageRail
                resolve={resolve}
                plan={plan}
                current={planIndex}
                disabled={disabled}
                labels={{
                  page: (index) => t("editor.pageLabel", { index }),
                  rotate: t("editor.rotatePage"),
                  duplicate: t("editor.duplicatePage"),
                  remove: t("editor.deletePage"),
                  moveUp: t("editor.movePageUp"),
                  moveDown: t("editor.movePageDown"),
                }}
                onSelect={setPlanIndex}
                onMove={(from, to) => {
                  apply((current) => ({
                    ...current,
                    pages: movePage(current.pages, from, to),
                  }));
                  setPlanIndex(to);
                }}
                onRotate={(index) =>
                  apply((current) => ({
                    ...current,
                    pages: rotatePage(current.pages, index, 90),
                  }))
                }
                onDuplicate={(index) =>
                  apply((current) => ({
                    ...current,
                    pages: duplicatePage(current.pages, index),
                  }))
                }
                onDelete={(index) => {
                  apply((current) => ({
                    ...current,
                    pages: deletePage(current.pages, index),
                  }));
                  setPlanIndex((current) => Math.max(0, Math.min(current, plan.length - 2)));
                }}
              />
            </div>

            <div className="order-1 flex flex-col gap-3 xl:order-2">
              <PageStage
                page={current}
                sourcePage={sourcePage}
                rotation={rotation}
                zoom={zoom}
                mode={mode}
                palette={palette}
                items={pageItems}
                selectedId={selectedId}
                disabled={disabled}
                newTextLabel={t("common.textPlaceholder")}
                stampText={t("editor.stampApproved")}
                removeLabel={t("common.remove")}
                editTextLabel={t("editor.editThisLine")}
                noTextLayerLabel={t("editor.noTextLayer")}
                onSelect={setSelectedId}
                onCreate={create}
                gestureFor={gestureFor}
                onRemove={(id) => {
                  apply((current) => removeItem(current, id));
                  setSelectedId(null);
                }}
              />

              <div className="flex items-center justify-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={planIndex === 0}
                  onClick={() => setPlanIndex((index) => Math.max(0, index - 1))}
                >
                  <ChevronLeft className="size-4" aria-hidden />
                  {t("common.previous")}
                </Button>
                <span className="text-sm font-semibold text-slate-600">
                  {t("common.pageOf", {
                    current: planIndex + 1,
                    total: plan.length || 1,
                  })}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={planIndex >= plan.length - 1}
                  onClick={() => setPlanIndex((index) => index + 1)}
                >
                  {t("common.next")}
                  <ChevronRight className="size-4" aria-hidden />
                </Button>
              </div>
            </div>

            <div className="order-3 flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t("editor.properties")}
              </h3>
              <Inspector
                item={selected}
                disabled={disabled}
                labels={inspectorLabels}
                onChange={(patch) =>
                  selectedId && apply((current) => updateItem(current, selectedId, patch))
                }
                onFront={() =>
                  selectedId && apply((current) => bringToFront(current, selectedId))
                }
                onRemove={() => {
                  if (!selectedId) return;
                  apply((current) => removeItem(current, selectedId));
                  setSelectedId(null);
                }}
              />
              <Alert tone="info">
                {mode === "editText"
                  ? t("editor.editTextHint")
                  : t("editor.cannotEditExistingText")}
              </Alert>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Tab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-xl px-3.5 py-1.5 text-sm font-semibold transition-colors",
        active
          ? "bg-gradient-to-r from-brand-600 to-fuchsia-600 text-white shadow-sm"
          : "text-slate-600 hover:bg-slate-100",
      )}
    >
      {children}
    </button>
  );
}

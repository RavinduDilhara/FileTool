/**
 * Shared vocabulary for the two interactive PDF tools.
 *
 * Deliberately free of pdf-lib types: these cross the worker boundary as
 * structured-clone payloads, so every member has to be a plain value. That
 * also keeps the panels (main thread) and the processors (worker) from sharing
 * a library import.
 */

/** The AcroForm widget kinds pdf-lib can both read and write. */
export type FormFieldKind =
  | "text"
  | "checkbox"
  | "radio"
  | "dropdown"
  | "optionlist";

export type FormField = {
  /** Fully-qualified field name; the key used when writing values back. */
  name: string;
  kind: FormFieldKind;
  /** Current value, as the document ships it. */
  value: string | boolean | string[];
  /** Choices for radio / dropdown / optionlist. */
  options?: string[];
  readOnly: boolean;
  required: boolean;
  /** Text fields only. */
  maxLength?: number;
  multiline?: boolean;
};

/** What the panel sends back for each field. Mirrors `FormField["value"]`. */
export type FormValues = Record<string, string | boolean | string[]>;

/**
 * A thing stamped on top of a page: a signature, a note, a highlight, a line.
 *
 * Geometry is normalised to the page's DISPLAYED box (0..1, origin top-left,
 * the same convention as the DOM) rather than PDF points. The panel measures
 * in CSS pixels at whatever zoom the user happens to be at, and the processor
 * multiplies back up - so the placement survives a different zoom, and
 * `placeOnPage` is the only code that has to know about PDF's bottom-left
 * origin and page rotation.
 *
 * `page` is the index in the ORIGINAL document, never in the reordered
 * output. The editor lets pages be moved, duplicated and deleted, and an item
 * that pointed at an output slot would jump to a different page the moment
 * one was dragged above it. The processor stamps first and reorders second,
 * so the two features cannot interfere.
 */
export type OverlayBox = {
  id: string;
  /** 0-based, in the ORIGINAL document. */
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** A freehand stroke: points normalised to the item's OWN box, 0..1. */
export type InkStroke = { x: number; y: number }[];

export type OverlayItem =
  | (OverlayBox & {
      kind: "image";
      /** PNG or JPEG bytes: a drawn signature, or an uploaded image. */
      data: Uint8Array;
    })
  | (OverlayBox & {
      kind: "text";
      text: string;
      /** Points, in the page's own coordinate space. */
      size: number;
      /** `#rrggbb`. */
      color: string;
      /** Helvetica by default; the three standard families are available. */
      font?: FontFamily;
      bold?: boolean;
      italic?: boolean;
      align?: "left" | "center" | "right";
    })
  | (OverlayBox & {
      /*
       * A piece of the document's OWN text, covered over and retyped.
       *
       * The only honest way to "edit" a PDF's text in a browser. The box is
       * painted with the colour sampled from behind the original run and the
       * new wording is drawn on top at the original baseline, so the line
       * sits where it did. It is a replacement, not a reflow: the text after
       * it on the page does not move up or down to make room.
       */
      kind: "replace";
      text: string;
      /** Points, measured off the original run. */
      size: number;
      color: string;
      /** Sampled from the page behind the run, so the patch is invisible. */
      background: string;
      font?: FontFamily;
      bold?: boolean;
      italic?: boolean;
      /** Where the original baseline sat, as a fraction down from the top. */
      baseline: number;
      /** What the document said before, for the "revert" button. */
      original: string;
    })
  | (OverlayBox & {
      kind: "note";
      /** Wrapped inside the box, over a filled panel. A sticky note, a stamp. */
      text: string;
      size: number;
      color: string;
      background: string;
      /** A stamp gets a heavy border and no fill; a note gets the reverse. */
      variant: "note" | "stamp";
      font?: FontFamily;
    })
  | (OverlayBox & {
      /**
       * A clickable area that opens a URL.
       *
       * A real PDF link annotation, not a picture of one: the rectangle
       * becomes a /Link annot, so a reader opens the address when it is
       * clicked. The optional underline is only decoration for the benefit
       * of someone looking at a printout.
       */
      kind: "link";
      url: string;
      color: string;
      underline: boolean;
    })
  | (OverlayBox & {
      kind: "highlight";
      color: string;
      /** 0..1. Drawn under nothing - PDF has no multiply blend here - so a
       *  low opacity is what keeps the text underneath readable. */
      opacity: number;
    })
  | (OverlayBox & {
      kind: "shape";
      shape: "rect" | "ellipse";
      /** Border colour. */
      color: string;
      /** `null` for an outline only. */
      fill: string | null;
      lineWidth: number;
      opacity: number;
    })
  | (OverlayBox & {
      kind: "ink";
      /** One entry per pen-down..pen-up. A straight line is two points. */
      strokes: InkStroke[];
      color: string;
      lineWidth: number;
      opacity: number;
    });

export type OverlayKind = OverlayItem["kind"];

/** The standard-14 families pdf-lib can embed with no font file. */
export type FontFamily = "helvetica" | "times" | "courier";

/**
 * What the output document is made of, one entry per OUTPUT page.
 *
 * Deleting a page is leaving it out; reordering is reordering the array;
 * duplicating is repeating a `source`. Expressing all three as one list means
 * the processor has a single code path and the UI a single drag target,
 * rather than three operations that have to be applied in the right order.
 */
export type PagePlanEntry = {
  /**
   * Index into the SOURCE LIST, not just the original document.
   *
   * Indices below the original page count are that page. Anything at or
   * above it is an entry in `extra` - a blank sheet, or a page lifted out of
   * a second PDF. Numbering them as a continuation of the original means
   * reordering, rotating, duplicating and deleting keep working on one list
   * with one set of rules, rather than needing a branch per page origin.
   */
  source: number;
  /** Added to whatever rotation the page already carries. */
  rotate: 0 | 90 | 180 | 270;
};

export type PagePlan = PagePlanEntry[];

/** Where a page that is NOT in the original document comes from. */
export type PageSource =
  | { kind: "blank"; width: number; height: number }
  | {
      kind: "import";
      /** Key into `EditPdfOptions.imports`. */
      doc: string;
      /** 0-based page index within that imported document. */
      page: number;
    };

/** Options for the `signPdf` processor. */
export type SignOptions = { items: OverlayItem[] };

/** Options for the `fillPdfForm` processor. */
export type FillFormOptions = { values: FormValues; flatten: boolean };

/**
 * Options for the all-in-one `editPdf` processor.
 *
 * Every part is optional so the one processor can serve a document that is
 * only form-filled, only annotated, or only reordered, without the UI having
 * to decide which narrower tool to dispatch to.
 */
export type EditPdfOptions = {
  values?: FormValues;
  flatten?: boolean;
  /**
   * Addressed by OUTPUT page index.
   *
   * The editor holds annotations against their SOURCE page, so that moving a
   * page cannot move someone's signature onto a different one. The mapping
   * to output positions happens on the way out, in `toOptions`, because by
   * then the plan is final - and because a page that was duplicated needs
   * its annotations emitted once per copy.
   */
  items?: OverlayItem[];
  /** Omitted or empty means "keep every page as it is". */
  pages?: PagePlan;
  /** Pages that are not in the original document, indexed after it. */
  extra?: PageSource[];
  /** The raw bytes of each imported document, keyed as `PageSource.doc`. */
  imports?: Record<string, Uint8Array>;
};

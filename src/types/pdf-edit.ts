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
 * A thing stamped on top of a page: a signature, a date, a tick, a note.
 *
 * Geometry is normalised to the page's DISPLAYED box (0..1, origin top-left,
 * the same convention as the DOM) rather than PDF points. The panel measures
 * in CSS pixels at whatever zoom the user happens to be at, and the processor
 * multiplies back up — so the placement survives a different zoom, and
 * `placeOnPage` is the only code that has to know about PDF's bottom-left
 * origin and page rotation.
 */
export type OverlayItem =
  | {
      id: string;
      kind: "image";
      /** 0-based. */
      page: number;
      x: number;
      y: number;
      width: number;
      height: number;
      /** PNG bytes: a drawn signature, or an uploaded image. */
      data: Uint8Array;
    }
  | {
      id: string;
      kind: "text";
      page: number;
      x: number;
      y: number;
      width: number;
      height: number;
      text: string;
      /** Points, in the page's own coordinate space. */
      size: number;
      /** `#rrggbb`. */
      color: string;
    };

/** Options for the `signPdf` processor. */
export type SignOptions = { items: OverlayItem[] };

/** Options for the `fillPdfForm` processor. */
export type FillFormOptions = { values: FormValues; flatten: boolean };

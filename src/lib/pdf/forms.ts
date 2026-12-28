import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
  PDFTextField,
  type PDFField,
} from "pdf-lib";
import type { FormField, FormValues } from "@/types/pdf-edit";

/**
 * AcroForm read/write.
 *
 * Kept apart from the processor so the PANEL can import `readFormFields`
 * alone: the panel has to show the fields before the user has pressed
 * anything, which means reading the form on the main thread. The write half
 * runs in the worker.
 *
 * Only the five field kinds pdf-lib can both read and write are surfaced.
 * Buttons and signature widgets are deliberately skipped rather than shown
 * disabled - a push button is not something to "fill in", and a digital
 * signature field needs a certificate we have no way to hold.
 */

/** Shared loader: both halves must treat a damaged or locked file alike. */
export async function loadForEditing(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "";
    if (/encrypt|password/i.test(message)) throw new Error("errors.pdfEncrypted");
    throw new Error("errors.pdfUnreadable");
  }
}

function describe(field: PDFField): FormField | null {
  const name = field.getName();
  const readOnly = field.isReadOnly();
  const required = field.isRequired();

  if (field instanceof PDFTextField) {
    const maxLength = field.getMaxLength();
    return {
      name,
      kind: "text",
      value: field.getText() ?? "",
      readOnly,
      required,
      multiline: field.isMultiline(),
      ...(maxLength === undefined ? {} : { maxLength }),
    };
  }

  if (field instanceof PDFCheckBox) {
    return { name, kind: "checkbox", value: field.isChecked(), readOnly, required };
  }

  if (field instanceof PDFRadioGroup) {
    return {
      name,
      kind: "radio",
      value: field.getSelected() ?? "",
      options: field.getOptions(),
      readOnly,
      required,
    };
  }

  if (field instanceof PDFDropdown) {
    return {
      name,
      kind: "dropdown",
      // A dropdown is multi-select in the spec; the first entry is what a
      // single-select widget shows.
      value: field.getSelected()[0] ?? "",
      options: field.getOptions(),
      readOnly,
      required,
    };
  }

  if (field instanceof PDFOptionList) {
    return {
      name,
      kind: "optionlist",
      value: field.getSelected(),
      options: field.getOptions(),
      readOnly,
      required,
    };
  }

  // PDFButton, PDFSignature, or a kind pdf-lib does not model.
  return null;
}

/** Every fillable field in the document, in the order the PDF declares them. */
export async function readFormFields(bytes: Uint8Array): Promise<FormField[]> {
  const doc = await loadForEditing(bytes);
  const fields: FormField[] = [];
  for (const field of doc.getForm().getFields()) {
    const described = describe(field);
    if (described) fields.push(described);
  }
  return fields;
}

export type FillResult = { bytes: Uint8Array; warnings: string[] };

/**
 * Write values back, optionally flattening.
 *
 * Every field is written inside its own try/catch. One field that refuses a
 * value - a character outside the font's encoding is the common case - must
 * not cost the user the other forty they filled in; it becomes a warning
 * naming the field instead.
 */
export async function fillForm(
  bytes: Uint8Array,
  values: FormValues,
  flatten: boolean,
): Promise<FillResult> {
  const doc = await loadForEditing(bytes);
  const warnings = fillFormIn(doc, values, flatten);
  return { bytes: await doc.save(), warnings };
}

/**
 * The same write, into a document the caller already holds.
 *
 * The all-in-one editor fills the form, stamps annotations on top and then
 * reorders the pages, all in one pass. Round-tripping through `save()` and
 * `load()` between each step would be three full re-parses of the file for
 * no benefit - and, because rebuilding for a page plan drops the AcroForm,
 * the order of those steps is load-bearing rather than incidental.
 */
export function fillFormIn(
  doc: PDFDocument,
  values: FormValues,
  flatten: boolean,
): string[] {
  const form = doc.getForm();
  const warnings: string[] = [];

  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in values)) continue;
    if (field.isReadOnly()) continue;

    const value = values[name];
    try {
      if (field instanceof PDFTextField && typeof value === "string") {
        field.setText(value);
      } else if (field instanceof PDFCheckBox && typeof value === "boolean") {
        if (value) field.check();
        else field.uncheck();
      } else if (field instanceof PDFRadioGroup && typeof value === "string") {
        if (value) field.select(value);
      } else if (field instanceof PDFDropdown && typeof value === "string") {
        if (value) field.select(value);
      } else if (field instanceof PDFOptionList && Array.isArray(value)) {
        if (value.length > 0) field.select(value);
      }
    } catch {
      warnings.push(`warnings.fieldNotWritten:field=${name}`);
    }
  }

  if (flatten) {
    try {
      form.flatten();
    } catch {
      // Flattening needs an appearance stream for every widget, and pdf-lib
      // builds those with a standard font. A field holding characters that
      // font cannot encode makes the whole call fail. Better to hand back a
      // correctly filled, still-interactive PDF than nothing at all.
      warnings.push("warnings.flattenFailed");
    }
  }

  return warnings;
}

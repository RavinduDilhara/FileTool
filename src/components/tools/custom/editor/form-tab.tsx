"use client";

import { useEffect, useState } from "react";
import { FileWarning, Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { useDynamicTranslations } from "@/i18n/dynamic";
import type { FormField, FormValues } from "@/types/pdf-edit";
import { FormFieldInput } from "../form-field-input";

/**
 * The editor's form tab: the document's own AcroForm, as real inputs.
 *
 * Reads the fields on the MAIN thread, because they have to be on screen
 * before the user presses anything - there is no run to dispatch yet. pdf-lib
 * is dynamically imported so it stays out of the other tools' bundles.
 *
 * Unlike the standalone tool, this writes into the editor's document state
 * rather than straight into the run options, so filling a field is undoable
 * alongside everything else.
 */
export function FormTab({
  file,
  values,
  flatten,
  disabled,
  onChange,
  onFlatten,
  onSeed,
}: {
  file: File;
  values: FormValues;
  flatten: boolean;
  disabled: boolean;
  onChange: (name: string, value: string | boolean | string[]) => void;
  onFlatten: (flatten: boolean) => void;
  /** The document's existing values, so an untouched field round-trips. */
  onSeed: (values: FormValues) => void;
}) {
  const t = useDynamicTranslations();

  /*
   * Tagged with the file it came from, and DERIVED by comparing that tag.
   * Resetting at the top of the effect would be a synchronous setState inside
   * an effect - a cascading render, and one frame where a new file shows the
   * previous file's fields.
   */
  const [loaded, setLoaded] = useState<{ file: File; fields: FormField[] } | null>(
    null,
  );
  const [error, setError] = useState<{ file: File; key: string } | null>(null);

  const fields = loaded?.file === file ? loaded.fields : null;
  const failure = error?.file === file ? error.key : null;

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const { readFormFields } = await import("@/lib/pdf/forms");
        const found = await readFormFields(bytes);
        if (cancelled) return;
        setLoaded({ file, fields: found });
        if (found.length > 0) {
          onSeed(Object.fromEntries(found.map((field) => [field.name, field.value])));
        }
      } catch (cause) {
        if (cancelled) return;
        setError({
          file,
          key: cause instanceof Error ? cause.message : "errors.pdfUnreadable",
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [file, onSeed]);

  if (failure) return <Alert tone="error">{t(failure)}</Alert>;

  if (fields === null) {
    return (
      <p className="flex items-center gap-2 text-sm font-medium text-brand-700">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t("common.readingForm")}
      </p>
    );
  }

  if (fields.length === 0) {
    return (
      <Alert tone="info" title={t("common.noFormFields")}>
        {t("common.noFormFieldsBody")}
      </Alert>
    );
  }

  const editable = fields.filter((field) => !field.readOnly);

  return (
    <fieldset disabled={disabled} className="flex flex-col gap-4">
      <legend className="sr-only">{t("common.formFields")}</legend>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-slate-700">
          {t("common.fieldCount", { count: fields.length })}
        </p>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            className="size-4 rounded border-slate-300 accent-brand-600"
            checked={flatten}
            onChange={(event) => onFlatten(event.target.checked)}
          />
          {t("settings.flatten.label")}
        </label>
      </div>

      {editable.length === 0 ? (
        <Alert tone="warning">
          <span className="flex items-center gap-2">
            <FileWarning className="size-4 shrink-0" aria-hidden />
            {t("warnings.allFieldsReadOnly")}
          </span>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((field) => (
          <FormFieldInput
            key={field.name}
            field={field}
            value={values[field.name] ?? field.value}
            onChange={(value) => onChange(field.name, value)}
          />
        ))}
      </div>
    </fieldset>
  );
}

"use client";

import { useEffect, useState } from "react";
import { FileWarning, Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { useDynamicTranslations } from "@/i18n/dynamic";
import type { FormField, FormValues } from "@/types/pdf-edit";
import { FormFieldInput } from "./form-field-input";
import type { CustomPanelProps } from "./index";

/**
 * Renders a PDF's own AcroForm as real inputs.
 *
 * The fields are read on the MAIN thread, not in the worker, because they have
 * to be on screen before the user presses anything — there is no run to
 * dispatch yet. pdf-lib is dynamically imported here so it stays out of every
 * other tool's bundle, exactly as the processors do it.
 *
 * Values are written straight into the run options under `values`, so the
 * existing pipeline carries them to the worker untouched.
 */
export function PdfFormPanel({ file, options, disabled, setOption }: CustomPanelProps) {
  const t = useDynamicTranslations();
  /*
   * Tagged with the file it came from, and the fields are DERIVED by
   * comparing that tag. Resetting them at the top of the effect would be a
   * synchronous setState inside an effect - a cascading render, and the one
   * frame where a new file still shows the previous file's fields.
   */
  const [loaded, setLoaded] = useState<
    { file: File; fields: FormField[] } | null
  >(null);
  const [error, setError] = useState<{ file: File; key: string } | null>(null);

  const fields = loaded?.file === file ? loaded.fields : null;
  const failure = error?.file === file ? error.key : null;

  const values = (options.values ?? {}) as FormValues;

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const { readFormFields } = await import("@/lib/pdf/forms");
        const found = await readFormFields(bytes);
        if (cancelled) return;
        setLoaded({ file, fields: found });
        // Seed the options with what the document already contains, so a user
        // who only edits one field still submits the other thirty unchanged.
        setOption(
          "values",
          Object.fromEntries(found.map((f) => [f.name, f.value])),
        );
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
  }, [file, setOption]);

  function update(name: string, value: string | boolean | string[]) {
    setOption("values", { ...values, [name]: value });
  }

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

  const editable = fields.filter((f) => !f.readOnly);

  return (
    <fieldset disabled={disabled} className="flex flex-col gap-4">
      <legend className="sr-only">{t("common.formFields")}</legend>

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-slate-700">
          {t("common.fieldCount", { count: fields.length })}
        </p>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            className="size-4 rounded border-slate-300 accent-brand-600"
            checked={options.flatten === true}
            onChange={(e) => setOption("flatten", e.target.checked)}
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
            onChange={(v) => update(field.name, v)}
          />
        ))}
      </div>
    </fieldset>
  );
}

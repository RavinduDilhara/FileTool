"use client";

import { useEffect, useState } from "react";
import { FileWarning, Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { useDynamicTranslations } from "@/i18n/dynamic";
import { cn } from "@/lib/utils";
import type { FormField, FormValues } from "@/types/pdf-edit";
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
          <FieldInput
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

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: FormField;
  value: string | boolean | string[];
  onChange: (value: string | boolean | string[]) => void;
}) {
  const id = `field-${field.name}`;
  // Field names come from the document, so they are the only label available.
  // They are shown verbatim rather than guessed at.
  const label = field.name + (field.required ? " *" : "");
  const inputClass =
    "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm outline-none focus:border-brand-300 disabled:bg-slate-50 disabled:text-slate-500";

  switch (field.kind) {
    case "checkbox":
      return (
        <label
          htmlFor={id}
          className="flex items-center gap-2 self-end pb-2 text-sm font-medium text-slate-700"
        >
          <input
            id={id}
            type="checkbox"
            disabled={field.readOnly}
            className="size-4 rounded border-slate-300 accent-brand-600"
            checked={value === true}
            onChange={(e) => onChange(e.target.checked)}
          />
          {label}
        </label>
      );

    case "radio":
    case "dropdown":
      return (
        <Field label={label} htmlFor={id}>
          <Select
            id={id}
            disabled={field.readOnly}
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value)}
          >
            <option value="" />
            {field.options?.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </Select>
        </Field>
      );

    case "optionlist":
      return (
        <Field label={label} htmlFor={id}>
          <select
            id={id}
            multiple
            disabled={field.readOnly}
            className={cn(inputClass, "h-28")}
            value={Array.isArray(value) ? value : []}
            onChange={(e) =>
              onChange(Array.from(e.target.selectedOptions, (o) => o.value))
            }
          >
            {field.options?.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </Field>
      );

    case "text":
      return (
        <Field label={label} htmlFor={id}>
          {field.multiline ? (
            <textarea
              id={id}
              rows={3}
              disabled={field.readOnly}
              maxLength={field.maxLength}
              className={inputClass}
              value={typeof value === "string" ? value : ""}
              onChange={(e) => onChange(e.target.value)}
            />
          ) : (
            <input
              id={id}
              type="text"
              disabled={field.readOnly}
              maxLength={field.maxLength}
              className={inputClass}
              value={typeof value === "string" ? value : ""}
              onChange={(e) => onChange(e.target.value)}
            />
          )}
        </Field>
      );
  }
}

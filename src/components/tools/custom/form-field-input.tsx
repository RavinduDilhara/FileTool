"use client";

import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { FormField } from "@/types/pdf-edit";

/**
 * One AcroForm widget as a real HTML input.
 *
 * Shared by the single-purpose "Fill PDF form" tool and by the all-in-one
 * editor's form tab. The two show the same fields with the same semantics, so
 * a second copy would only be a second place for a field kind to be handled
 * slightly differently.
 */
export function FormFieldInput({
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

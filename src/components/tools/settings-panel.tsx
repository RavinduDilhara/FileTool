"use client";

import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { useDynamicTranslations } from "@/i18n/dynamic";
import type { SettingField } from "@/types/tool";

/**
 * Renders ToolConfig.settings. This is why 27 tools don't need 27 forms —
 * a new option is a line of data in the registry plus a translation key.
 *
 * Labels resolve shared-first: `settings.<name>.label` covers every tool that
 * uses an option called `pages` or `quality`. A tool overrides it only when it
 * genuinely means something different, via `tools.<key>.settings.<name>`.
 * Without this, 27 tools x 4 locales would mean hundreds of duplicate strings.
 */
export function SettingsPanel({
  fields,
  values,
  disabled,
  translationKey,
  onChange,
}: {
  fields: SettingField[];
  values: Record<string, unknown>;
  disabled: boolean;
  translationKey: string;
  onChange: (name: string, value: unknown) => void;
}) {
  const t = useDynamicTranslations();

  const label = (name: string) => {
    const override = `tools.${translationKey}.settings.${name}`;
    return t.has(override) ? t(override) : t(`settings.${name}.label`);
  };
  const hint = (name: string) => {
    const key = `settings.${name}.hint`;
    return t.has(key) ? t(key) : undefined;
  };

  return (
    <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
      <legend className="sr-only">{t("common.settings")}</legend>
      {fields.map((field) => {
        const id = `setting-${field.name}`;
        switch (field.kind) {
          case "select":
            return (
              <Field
                key={field.name}
                label={label(field.name)}
                htmlFor={id}
                hint={hint(field.name)}
              >
                <Select
                  id={id}
                  value={String(values[field.name] ?? field.defaultValue)}
                  onChange={(e) => onChange(field.name, e.target.value)}
                >
                  {field.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {t(option.labelKey)}
                    </option>
                  ))}
                </Select>
              </Field>
            );
          case "toggle":
            return (
              <div key={field.name} className="flex items-start gap-2 sm:pt-7">
                <input
                  id={id}
                  type="checkbox"
                  className="mt-0.5 size-4 rounded border-slate-300 accent-brand-600"
                  checked={Boolean(values[field.name] ?? field.defaultValue)}
                  onChange={(e) => onChange(field.name, e.target.checked)}
                />
                <label htmlFor={id} className="text-sm font-medium text-slate-700">
                  {label(field.name)}
                </label>
              </div>
            );
          case "number":
            return (
              <Field
                key={field.name}
                label={label(field.name)}
                htmlFor={id}
                hint={hint(field.name)}
              >
                <input
                  id={id}
                  type="number"
                  min={field.min}
                  max={field.max}
                  step={field.step ?? 1}
                  value={Number(values[field.name] ?? field.defaultValue)}
                  onChange={(e) => onChange(field.name, Number(e.target.value))}
                  className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm shadow-sm outline-none focus:border-brand-300"
                />
              </Field>
            );
          case "text":
            return (
              <Field
                key={field.name}
                label={label(field.name)}
                htmlFor={id}
                hint={hint(field.name)}
              >
                <input
                  id={id}
                  type="text"
                  value={String(values[field.name] ?? field.defaultValue)}
                  placeholder={
                    field.placeholderKey ? t(field.placeholderKey) : undefined
                  }
                  onChange={(e) => onChange(field.name, e.target.value)}
                  className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm shadow-sm outline-none focus:border-brand-300"
                />
              </Field>
            );
        }
      })}
    </fieldset>
  );
}

"use client";

import { useLocale } from "next-intl";
import { useParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";
import { LOCALE_STORAGE_KEY } from "@/i18n/negotiate";
import { locales, localeNames, type Locale } from "@/i18n/routing";
import { Select } from "@/components/ui/select";

/**
 * Keeps the visitor on the equivalent page when switching, because slugs are
 * identical across locales (/de/tools/merge-pdf, not /de/werkzeuge/pdf-vereinen).
 * Readable language names, never flags — flags are countries, not languages.
 */
export function LocaleSwitcher({ label }: { label: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const params = useParams();
  const router = useRouter();

  return (
    <Select
      aria-label={label}
      value={locale}
      onChange={(event) => {
        // Remember the choice so a later visit to `/` honours it instead of
        // re-deriving from navigator.languages. A bare string under its own
        // key, because the script inlined into `/` reads it before any bundle.
        try {
          window.localStorage.setItem(LOCALE_STORAGE_KEY, event.target.value);
        } catch {
          // Private mode: detection still works, it just won't be remembered.
        }
        router.replace(
          // @ts-expect-error -- pathnames are untyped in this phase
          { pathname, params },
          { locale: event.target.value as Locale },
        );
      }}
    >
      {locales.map((value) => (
        <option key={value} value={value}>
          {localeNames[value]}
        </option>
      ))}
    </Select>
  );
}

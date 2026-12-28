import { defineRouting } from "next-intl/routing";
import { locales, defaultLocale } from "@/i18n/locales";

export const routing = defineRouting({
  locales,
  defaultLocale,
  // "always" is mandatory for a static export: `as-needed` relies on middleware
  // rewriting `/` -> `/en`, and middleware does not run on static hosting.
  localePrefix: "always",
});

// Re-exported so application code has a single import site for locale data.
export { locales, defaultLocale, isLocale, localeNames } from "@/i18n/locales";
export type { Locale } from "@/i18n/locales";

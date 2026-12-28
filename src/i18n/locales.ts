/**
 * The locale list, with NO runtime imports.
 *
 * Separated from `routing.ts` (which imports `next-intl/routing`) so that build
 * scripts can read it through Node's TypeScript stripping. `routing.ts`
 * re-exports everything here, so application code keeps importing from
 * `@/i18n/routing` and never needs to know this split exists.
 */
export const locales = ["en", "de", "fr", "es"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

export const localeNames: Record<Locale, string> = {
  en: "English",
  de: "Deutsch",
  fr: "Français",
  es: "Español",
};

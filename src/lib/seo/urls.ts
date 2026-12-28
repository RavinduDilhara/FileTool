import { site } from "@/config/site";
import type { Locale } from "@/i18n/locales";
import { defaultLocale, locales } from "@/i18n/locales";
import { getPathname } from "@/i18n/navigation";

/**
 * Canonical + hreflang construction, in one place.
 *
 * Written once here rather than inline in each page's `generateMetadata`: the
 * x-default entry and the "every locale lists every other locale" rule are
 * exactly the kind of detail that is correct on the page where it was first
 * written and quietly wrong on the next three.
 */

/**
 * Locale-prefixed path for a route, e.g. `/de/tools/merge-pdf/`.
 *
 * The trailing slash is added here, not by next-intl: `getPathname` returns
 * `/de/tools/merge-pdf` while `trailingSlash: true` in `next.config.ts` makes
 * the static export emit `de/tools/merge-pdf/index.html`, which hosts serve at
 * the slashed URL and redirect the unslashed one to. A canonical pointing at a
 * redirect is a self-inflicted wound, so normalise once, here, for canonicals,
 * hreflang and the sitemap alike.
 */
export function localePath(href: string, locale: Locale): string {
  const path = getPathname({ href, locale });
  return path.endsWith("/") ? path : `${path}/`;
}

/** Absolute URL for a route in one locale. */
export function absoluteUrl(href: string, locale: Locale): string {
  return `${site.url}${localePath(href, locale)}`;
}

/**
 * `alternates` for Next metadata: the canonical for this locale plus one
 * hreflang per locale and an `x-default` pointing at the default locale.
 */
export function alternatesFor(href: string, locale: Locale) {
  return {
    canonical: absoluteUrl(href, locale),
    languages: Object.fromEntries([
      ...locales.map((alternate) => [alternate, absoluteUrl(href, alternate)]),
      ["x-default", absoluteUrl(href, defaultLocale)],
    ]),
  };
}

/**
 * The `alternates.languages` map in the shape `sitemap.ts` wants. It omits
 * `x-default`, which is a valid hreflang value but not a valid
 * `xhtml:link` entry Google accepts in a sitemap.
 */
export function sitemapLanguages(href: string): Record<string, string> {
  return Object.fromEntries(
    locales.map((locale) => [locale, absoluteUrl(href, locale)]),
  );
}

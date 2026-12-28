import { getTranslations } from "next-intl/server";
import { redirectScript } from "@/i18n/negotiate";
import { defaultLocale, locales, localeNames } from "@/i18n/routing";
import { site } from "@/config/site";
import "./globals.css";

/**
 * The GLOBAL not-found page: anything that doesn't match a route under
 * `[locale]`, including `/` itself in dev.
 *
 * It renders its own `<html>` and `<body>` because the root layout
 * (`app/layout.tsx`) deliberately does not. `<html lang>` has to vary per
 * locale, which a single root layout cannot express, so the document tags live
 * in `[locale]/layout.tsx` — and every route that bypasses that layout must
 * supply them itself. Next 16 enforces this: without it, `/` throws "Missing
 * <html> and <body> tags in the root layout" in dev and the exported
 * `404.html` is emitted with no document element at all.
 *
 * `scripts/postbuild.mjs` now asserts that every exported page has an `<html>`
 * element, so this cannot regress silently again.
 *
 * It also carries the language-negotiation script, which moves a visitor who
 * landed on `/` to the locale their browser asks for. The script guards on the
 * path, so a genuine dead URL still renders this page as a 404 rather than
 * being bounced to the homepage.
 */
export default async function GlobalNotFound() {
  // No locale segment to read, so this page is always in the default locale.
  const t = await getTranslations({ locale: defaultLocale, namespace: "common" });

  return (
    <html lang={defaultLocale}>
      <head>
        {/* Runs during HTML parse, before React hydrates, so a visitor on `/`
            never sees this page before being redirected. */}
        <script
          dangerouslySetInnerHTML={{
            __html: redirectScript(locales, defaultLocale),
          }}
        />
      </head>
      <body className="min-h-dvh">
        <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-20">
          <div className="flex flex-col gap-2">
            <h1 className="bg-gradient-to-r from-brand-600 to-fuchsia-600 bg-clip-text text-3xl font-bold tracking-tight text-transparent">
              {t("notFoundTitle")}
            </h1>
            <p className="text-slate-600">{t("notFoundBody")}</p>
          </div>

          {/* Plain anchors, not next-intl's Link: there is no locale context
              here. These are also the no-JavaScript path for `/`, which is why
              they stay visible rather than being replaced by a spinner. */}
          <nav className="flex flex-wrap gap-3">
            {locales.map((locale) => (
              <a
                key={locale}
                href={`/${locale}/`}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-card transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:text-brand-700 hover:shadow-card-hover"
              >
                {site.name} &middot; {localeNames[locale]}
              </a>
            ))}
          </nav>
        </main>
      </body>
    </html>
  );
}

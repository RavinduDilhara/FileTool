import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ShieldCheck, Sparkles } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { locales, isLocale } from "@/i18n/routing";
import { LocaleSwitcher } from "@/components/common/locale-switcher";
import { site } from "@/config/site";
import "../globals.css";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "site" });
  return {
    metadataBase: new URL(site.url),
    title: { default: t("title"), template: `%s · ${site.name}` },
    description: t("description"),
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  // MANDATORY for static export: without this every page renders in the default
  // locale. Must be called in EVERY page and layout under [locale].
  setRequestLocale(locale);

  const t = await getTranslations("navigation");

  return (
    <html lang={locale}>
      <body className="min-h-dvh">
        {/*
          Locale context ONLY — `messages={{}}` deliberately ships no catalogue.
          Client components in the header (LocaleSwitcher) need the locale, not
          translations; its label is passed as a prop from the server.

          Pages provide the message slices their own client islands need (see
          the tool page). Serializing the full catalogue here would put every
          tool's strings into every page's payload — fine at 2 tools, ruinous
          at 100. `children` is still server-rendered and passed as a prop, so
          this does not make the page content client-side.
        */}
        <NextIntlClientProvider messages={{}}>
          {/* Sticky and translucent: the catalogue is long, and the language
              switcher should never be more than a glance away. */}
          <header className="sticky top-0 z-30 border-b border-white/60 bg-white/70 backdrop-blur-xl">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5">
              <Link href="/" className="group flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-fuchsia-600 text-white shadow-[0_6px_18px_-6px] shadow-brand-600/70 transition-transform duration-200 group-hover:scale-105">
                  <Sparkles className="size-5" aria-hidden />
                </span>
                <span className="bg-gradient-to-r from-brand-700 to-fuchsia-600 bg-clip-text text-lg font-bold tracking-tight text-transparent">
                  {site.name}
                </span>
              </Link>
              <LocaleSwitcher label={t("language")} />
            </div>
          </header>

          <main className="mx-auto max-w-6xl px-4 py-10 sm:py-14">{children}</main>

          <footer className="mt-16 border-t border-slate-200/70 bg-white/60">
            <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-7 text-sm text-slate-600">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-100">
                <ShieldCheck className="size-5" aria-hidden />
              </span>
              <p>{t("privacyNote")}</p>
            </div>
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

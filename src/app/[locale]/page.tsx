import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { JsonLd } from "@/components/common/json-ld";
import { isLocale, locales, type Locale } from "@/i18n/routing";
import { webSiteLd } from "@/lib/seo/structured-data";
import { absoluteUrl, alternatesFor } from "@/lib/seo/urls";
import { Hero } from "./_components/hero";
import { CategoryNav } from "./_components/category-nav";
import { PopularTools } from "./_components/popular-tools";
import { AllTools } from "./_components/all-tools";

type Params = Promise<{ locale: string }>;

/**
 * Declared on the PAGE, not just inherited from `[locale]/layout.tsx`.
 *
 * Next can walk up to a parent layout for a segment's params, but every other
 * route here (`tools/[slug]`, `category/[slug]`) enumerates its own, and
 * relying on inheritance for exactly one of them is the sort of asymmetry
 * that produces "missing param in generateStaticParams()" only under
 * `output: export`, only sometimes, and only in dev. Four lines to not
 * depend on it.
 */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};

  const t = await getTranslations({ locale, namespace: "site" });
  return {
    title: t("title"),
    description: t("description"),
    alternates: alternatesFor("/", locale),
  };
}

export default async function HomePage({ params }: { params: Params }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!isLocale(locale)) notFound();

  const t = await getTranslations("site");

  return (
    <>
      <JsonLd
        data={webSiteLd({
          name: t("title"),
          description: t("description"),
          url: absoluteUrl("/", locale as Locale),
          inLanguage: locale,
        })}
      />
      <Hero locale={locale} />
      <div className="flex flex-col gap-12">
        <CategoryNav />
        <PopularTools />
      </div>
      <AllTools />
    </>
  );
}

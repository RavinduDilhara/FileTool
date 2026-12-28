import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/common/breadcrumbs";
import { JsonLd } from "@/components/common/json-ld";
import { ToolCard } from "@/components/tools/tool-card";
import { accentFor } from "@/components/common/accent";
import { Icon } from "@/components/common/icon";
import { cn } from "@/lib/utils";
import { categories, getCategory } from "@/config/categories";
import { toolsInCategory } from "@/config/tools";
import { getDynamicTranslations } from "@/i18n/dynamic-server";
import { isLocale, locales, type Locale } from "@/i18n/routing";
import { breadcrumbLd, collectionPageLd } from "@/lib/seo/structured-data";
import { absoluteUrl, alternatesFor } from "@/lib/seo/urls";
import { setRequestLocale } from "next-intl/server";

/**
 * One page per non-empty category, per locale.
 *
 * Empty categories are deliberately not rendered: `word` is in the registry so
 * the navigation and the type exist ahead of Phase 4, but shipping an indexable
 * page listing zero tools is a thin-content page that competes with the
 * homepage for the same query and wins nothing.
 */
export function generateStaticParams() {
  const populated = categories.filter(
    (category) => toolsInCategory(category.id).length > 0,
  );
  return locales.flatMap((locale) =>
    populated.map((category) => ({ locale, slug: category.slug })),
  );
}

type Params = Promise<{ locale: string; slug: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const category = getCategory(slug);
  if (!category || !isLocale(locale)) return {};

  setRequestLocale(locale);
  const t = await getDynamicTranslations();

  return {
    title: t(`categories.${category.id}.title`),
    description: t(`categories.${category.id}.description`),
    alternates: alternatesFor(`/category/${slug}`, locale),
  };
}

export default async function CategoryPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const category = getCategory(slug);
  if (!category || !isLocale(locale)) notFound();

  const tools = toolsInCategory(category.id);
  if (tools.length === 0) notFound();

  const t = await getDynamicTranslations();
  const name = t(`categories.${category.id}.name`);
  const description = t(`categories.${category.id}.description`);
  const url = absoluteUrl(`/category/${slug}`, locale as Locale);
  const accent = accentFor(category.accent);

  const crumbs: BreadcrumbItem[] = [
    { name: t("navigation.home"), href: "/" },
    { name },
  ];

  return (
    <div className="flex flex-col gap-8">
      <JsonLd
        data={[
          collectionPageLd({
            name,
            description,
            url,
            inLanguage: locale,
            items: tools.map((tool) => ({
              name: t(`tools.${tool.translationKey}.title`),
              url: absoluteUrl(`/tools/${tool.slug}`, locale as Locale),
            })),
          }),
          breadcrumbLd([
            { name: t("navigation.home"), url: absoluteUrl("/", locale as Locale) },
            { name, url },
          ]),
        ]}
      />

      <Breadcrumbs items={crumbs} label={t("navigation.breadcrumb")} />

      <header
        className={cn(
          "flex flex-col gap-3 rounded-3xl bg-gradient-to-br p-6 ring-1 ring-inset ring-white/60 sm:p-8",
          accent.wash,
        )}
      >
        <span className="flex size-12 items-center justify-center rounded-2xl bg-white/80 shadow-card">
          <Icon name={category.icon} className={cn("size-6", accent.text)} />
        </span>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          {name}
        </h1>
        <p className="max-w-2xl text-lg leading-relaxed text-slate-700">
          {description}
        </p>
        <p className="text-sm font-semibold text-slate-600">
          {t("common.toolCount", { count: tools.length })}
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tools.map((tool) => (
          <ToolCard key={tool.slug} tool={tool} />
        ))}
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/common/breadcrumbs";
import { FaqList } from "@/components/common/faq-list";
import { JsonLd } from "@/components/common/json-ld";
import { RelatedTools } from "@/components/tools/related-tools";
import { ToolRunner } from "@/components/tools/tool-runner";
import { accentFor } from "@/components/common/accent";
import { Icon } from "@/components/common/icon";
import { cn } from "@/lib/utils";
import { getCategoryById } from "@/config/categories";
import { getTool, relatedTools, tools } from "@/config/tools";
import { getDynamicTranslations } from "@/i18n/dynamic-server";
import { isLocale, locales, type Locale } from "@/i18n/routing";
import { collectFaqEntries } from "@/lib/content/faq";
import {
  breadcrumbLd,
  faqPageLd,
  softwareApplicationLd,
} from "@/lib/seo/structured-data";
import { absoluteUrl, alternatesFor } from "@/lib/seo/urls";

/** Every locale x every tool, pre-rendered at build time. */
export function generateStaticParams() {
  return locales.flatMap((locale) =>
    tools.map((tool) => ({ locale, slug: tool.slug })),
  );
}

type Params = Promise<{ locale: string; slug: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const tool = getTool(slug);
  if (!tool || !isLocale(locale)) return {};

  const t = await getTranslations({ locale, namespace: "tools" });

  return {
    title: t(`${tool.translationKey}.title` as never),
    description: t(`${tool.translationKey}.description` as never),
    alternates: alternatesFor(`/tools/${slug}`, locale),
  };
}

export default async function ToolPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const tool = getTool(slug);
  if (!tool || !isLocale(locale)) notFound();

  const t = await getTranslations("tools");
  // Keys composed from registry data (`contentKey`, category id), so the
  // string-keyed translator rather than next-intl's literal key types.
  const content = await getDynamicTranslations();
  const key = tool.translationKey;
  const title = t(`${key}.title` as never);
  const description = t(`${key}.description` as never);

  // Only what the client island actually reads: the shared UI strings plus THIS
  // tool's own entry. A 100-tool catalogue stays on the server.
  const messages = await getMessages();
  const scopedMessages = {
    common: messages.common,
    howTo: messages.howTo,
    progress: messages.progress,
    settings: messages.settings,
    warnings: messages.warnings,
    errors: messages.errors,
    tools: { [key]: (messages.tools as Record<string, unknown>)[key] },
    /*
     * The editor's own forty-odd strings, and ONLY for the editor. Every
     * other tool page would otherwise carry labels for a panel it never
     * renders, on 120 pages, in four languages.
     */
    ...(tool.customUi === "pdf-editor" ? { editor: messages.editor } : {}),
  };

  const category = getCategoryById(tool.category);
  const accent = accentFor(category?.accent);
  const crumbs: BreadcrumbItem[] = [
    { name: content("navigation.home"), href: "/" },
    ...(category
      ? [
          {
            name: content(`categories.${category.id}.name`),
            href: `/category/${category.slug}`,
          },
        ]
      : []),
    { name: title },
  ];

  /*
   * The family's own questions first, then the three that apply to every tool
   * (privacy, size limits, no install). Tool-specific answers lead; the shared
   * reassurance follows.
   */
  const faqEntries = collectFaqEntries(content, [
    `faq.${tool.contentKey}`,
    "faq.shared",
  ]);

  const related = relatedTools(tool);
  const url = absoluteUrl(`/tools/${slug}`, locale as Locale);

  return (
    <article className="flex flex-col gap-8">
      <JsonLd
        data={[
          softwareApplicationLd({
            name: title,
            description,
            url,
            inLanguage: locale,
          }),
          faqPageLd(faqEntries),
          breadcrumbLd(
            crumbs.map((crumb) => ({
              name: crumb.name,
              url: crumb.href
                ? absoluteUrl(crumb.href, locale as Locale)
                : url,
            })),
          ),
        ]}
      />

      <Breadcrumbs items={crumbs} label={content("navigation.breadcrumb")} />

      {/* Server-rendered: zero JS. The accent comes from the tool's category,
          so a PDF tool and an image tool are distinguishable at a glance. */}
      <header
        className={cn(
          "flex flex-col gap-3 rounded-3xl bg-gradient-to-br p-6 ring-1 ring-inset ring-white/60 sm:p-8",
          accent.wash,
        )}
      >
        <span className="flex size-12 items-center justify-center rounded-2xl bg-white/80 shadow-card">
          <Icon name={tool.icon} className={cn("size-6", accent.text)} />
        </span>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          {title}
        </h1>
        <p className="max-w-2xl text-lg leading-relaxed text-slate-700">
          {description}
        </p>
      </header>

      {/* The one client island on this page */}
      <NextIntlClientProvider messages={scopedMessages}>
        <ToolRunner tool={tool} />
      </NextIntlClientProvider>

      {/* Shared how-to text: tools in a family give the same instructions, so
          27 tools need 9 how-to messages rather than 27. */}
      <section className="flex flex-col gap-3 rounded-3xl border border-slate-200/70 bg-white/80 p-6 shadow-card sm:p-7">
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          {content(`howTo.${tool.contentKey}.title`)}
        </h2>
        <p className="max-w-3xl leading-relaxed text-slate-700">
          {content(`howTo.${tool.contentKey}.body`)}
        </p>
      </section>

      <FaqList title={content("common.faqTitle")} entries={faqEntries} />

      <RelatedTools title={content("common.relatedTools")} tools={related} />
    </article>
  );
}

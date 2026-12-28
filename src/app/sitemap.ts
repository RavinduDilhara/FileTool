import type { MetadataRoute } from "next";
import { categories } from "@/config/categories";
import { tools, toolsInCategory } from "@/config/tools";
import { defaultLocale, locales } from "@/i18n/routing";
import { absoluteUrl, sitemapLanguages } from "@/lib/seo/urls";
/**
 * Required by `output: "export"`: metadata routes are Route Handlers under the
 * hood, and Next refuses to pre-render one for a static export unless it is
 * explicitly declared static.
 */
export const dynamic = "force-static";


/**
 * Built once at `next build` and emitted as a static `sitemap.xml`, which is
 * the only form that works without a server.
 *
 * Every URL is listed for every locale AND carries the full `languages` map, so
 * each of the four translations declares the other three. Listing only the
 * default locale is the usual mistake: the translated pages then look like
 * orphans rather than alternates.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const routes: { href: string; priority: number }[] = [
    { href: "/", priority: 1 },
    ...categories
      // Matches `generateStaticParams` in the category route: a category with
      // no tools has no page, so it must not appear here either.
      .filter((category) => toolsInCategory(category.id).length > 0)
      .map((category) => ({
        href: `/category/${category.slug}`,
        priority: 0.8,
      })),
    ...tools.map((tool) => ({
      href: `/tools/${tool.slug}`,
      // Featured tools are the entry points we actually compete for.
      priority: tool.featured ? 0.9 : 0.7,
    })),
  ];

  const lastModified = new Date();

  return routes.flatMap(({ href, priority }) => {
    const languages = sitemapLanguages(href);
    return locales.map((locale) => ({
      url: absoluteUrl(href, locale),
      lastModified,
      changeFrequency: "monthly" as const,
      // Nudge the default locale above its translations for ambiguous queries.
      priority: locale === defaultLocale ? priority : priority - 0.1,
      alternates: { languages },
    }));
  });
}

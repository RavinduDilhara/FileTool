import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import { categories } from "@/config/categories";
import { site } from "@/config/site";
import { relatedTools, tools, toolsInCategory } from "@/config/tools";
import { locales } from "@/i18n/routing";
import { collectFaqEntries } from "@/lib/content/faq";
import type { DynamicTranslator } from "@/i18n/dynamic";
import {
  breadcrumbLd,
  collectionPageLd,
  faqPageLd,
  serializeLd,
  softwareApplicationLd,
} from "@/lib/seo/structured-data";
import { absoluteUrl, alternatesFor, sitemapLanguages } from "@/lib/seo/urls";
import sitemap from "@/app/sitemap";
import robots from "@/app/robots";

/** A translator backed by en.json, standing in for next-intl's. */
function translator(): DynamicTranslator {
  const read = (path: string): unknown =>
    path
      .split(".")
      .reduce<unknown>(
        (node, key) =>
          node !== null && typeof node === "object"
            ? (node as Record<string, unknown>)[key]
            : undefined,
        en,
      );

  const t = ((key: string) => String(read(key))) as DynamicTranslator;
  t.has = (key: string) => typeof read(key) === "string";
  return t;
}

describe("canonical and hreflang URLs", () => {
  it("builds absolute, locale-prefixed URLs", () => {
    expect(absoluteUrl("/tools/merge-pdf", "en")).toBe(
      `${site.url}/en/tools/merge-pdf/`,
    );
    expect(absoluteUrl("/", "de")).toBe(`${site.url}/de/`);
  });

  it("lists every locale plus x-default, pointing at the default locale", () => {
    const { canonical, languages } = alternatesFor("/tools/merge-pdf", "fr");

    expect(canonical).toBe(`${site.url}/fr/tools/merge-pdf/`);
    for (const locale of locales) {
      expect(languages[locale]).toBe(`${site.url}/${locale}/tools/merge-pdf/`);
    }
    expect(languages["x-default"]).toBe(languages.en);
  });

  it("omits x-default from the sitemap language map", () => {
    // x-default is a valid hreflang value but not a valid xhtml:link entry.
    expect(Object.keys(sitemapLanguages("/")).sort()).toEqual(
      [...locales].sort(),
    );
  });
});

describe("sitemap", () => {
  const entries = sitemap();
  const urls = entries.map((entry) => entry.url);
  const populated = categories.filter(
    (category) => toolsInCategory(category.id).length > 0,
  );

  it("lists home, every populated category and every tool, in every locale", () => {
    const expected =
      locales.length * (1 + populated.length + tools.length);
    expect(entries).toHaveLength(expected);
  });

  it("has no duplicate URLs", () => {
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("omits categories that have no page", () => {
    const empty = categories.filter(
      (category) => toolsInCategory(category.id).length === 0,
    );
    // `word` is in the registry ahead of Phase 4 but has no tools yet.
    expect(empty.length).toBeGreaterThan(0);
    for (const category of empty) {
      expect(urls.some((url) => url.includes(`/category/${category.slug}/`))).toBe(
        false,
      );
    }
  });

  it("declares all four alternates on every entry", () => {
    for (const entry of entries) {
      expect(Object.keys(entry.alternates?.languages ?? {}).sort()).toEqual(
        [...locales].sort(),
      );
    }
  });

  it("uses absolute URLs under the configured origin", () => {
    for (const url of urls) expect(url.startsWith(`${site.url}/`)).toBe(true);
  });

  it("keeps priorities inside the valid range", () => {
    for (const entry of entries) {
      expect(entry.priority).toBeGreaterThan(0);
      expect(entry.priority).toBeLessThanOrEqual(1);
    }
  });
});

describe("robots", () => {
  it("points at the sitemap and keeps the data directories out", () => {
    const result = robots();
    expect(result.sitemap).toBe(`${site.url}/sitemap.xml`);
    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rule?.disallow).toContain("/search/");
  });
});

describe("structured data", () => {
  it("marks a tool as a free, browser-based SoftwareApplication", () => {
    const ld = softwareApplicationLd({
      name: "Merge PDF",
      description: "Combine PDFs.",
      url: `${site.url}/en/tools/merge-pdf/`,
      inLanguage: "en",
    }) as Record<string, unknown>;

    expect(ld["@type"]).toBe("SoftwareApplication");
    expect(ld.isAccessibleForFree).toBe(true);
    // Without an offer the block is ineligible for rich results entirely.
    expect((ld.offers as Record<string, unknown>).price).toBe("0");
  });

  it("declines to emit an empty FAQ or a single-item breadcrumb", () => {
    expect(faqPageLd([])).toBeNull();
    expect(breadcrumbLd([{ name: "Home", url: site.url }])).toBeNull();
  });

  it("numbers breadcrumb positions from 1", () => {
    const ld = breadcrumbLd([
      { name: "Home", url: `${site.url}/en/` },
      { name: "PDF tools", url: `${site.url}/en/category/pdf-tools/` },
      { name: "Merge PDF", url: `${site.url}/en/tools/merge-pdf/` },
    ]) as Record<string, unknown>;

    const items = ld.itemListElement as Record<string, unknown>[];
    expect(items.map((item) => item.position)).toEqual([1, 2, 3]);
  });

  it("counts the items in a collection page", () => {
    const ld = collectionPageLd({
      name: "PDF tools",
      description: "...",
      url: `${site.url}/en/category/pdf-tools/`,
      inLanguage: "en",
      items: [
        { name: "A", url: "https://example.com/a" },
        { name: "B", url: "https://example.com/b" },
      ],
    }) as Record<string, unknown>;

    const list = ld.mainEntity as Record<string, unknown>;
    expect(list.numberOfItems).toBe(2);
  });

  it("escapes < so a translated string cannot close the script element", () => {
    const serialized = serializeLd({ name: "</script><img onerror=x>" });
    expect(serialized).not.toContain("</script>");
    // Still valid JSON, so consumers parse it unchanged.
    expect(JSON.parse(serialized).name).toBe("</script><img onerror=x>");
  });
});

describe("FAQ collection", () => {
  const t = translator();

  it("collects family questions before the shared ones", () => {
    const entries = collectFaqEntries(t, ["faq.mergeFiles", "faq.shared"]);
    expect(entries).toHaveLength(5); // 2 family + 3 shared
    expect(entries[0]?.question).toBe(en.faq.mergeFiles.q1);
    expect(entries[2]?.question).toBe(en.faq.shared.q1);
  });

  it("returns nothing for an unknown family", () => {
    expect(collectFaqEntries(t, ["faq.doesNotExist"])).toEqual([]);
  });

  it("gives every tool a non-empty FAQ", () => {
    for (const tool of tools) {
      const entries = collectFaqEntries(t, [
        `faq.${tool.contentKey}`,
        "faq.shared",
      ]);
      expect(entries.length, tool.slug).toBeGreaterThanOrEqual(5);
      for (const entry of entries) {
        expect(entry.question.trim(), tool.slug).not.toBe("");
        expect(entry.answer.trim(), tool.slug).not.toBe("");
      }
    }
  });
});

describe("related tools", () => {
  it("never links a tool to itself", () => {
    for (const tool of tools) {
      expect(relatedTools(tool).map((t) => t.slug)).not.toContain(tool.slug);
    }
  });

  it("gives every tool at least one outbound link", () => {
    // An orphan page is the thing internal linking exists to prevent.
    for (const tool of tools) {
      expect(relatedTools(tool).length, tool.slug).toBeGreaterThan(0);
    }
  });

  it("prefers siblings that share a processor", () => {
    const jpgToPng = tools.find((tool) => tool.slug === "jpg-to-png")!;
    expect(relatedTools(jpgToPng)[0]?.processor).toBe("imageConvert");
  });

  it("returns no duplicates and respects the limit", () => {
    for (const tool of tools) {
      const related = relatedTools(tool, 4);
      expect(related.length).toBeLessThanOrEqual(4);
      expect(new Set(related.map((t) => t.slug)).size).toBe(related.length);
    }
  });
});

import { site } from "@/config/site";

/**
 * schema.org builders. Pure functions over plain data so they are unit-testable
 * in Node and contain no React, no next-intl and no request context.
 */

type Thing = Record<string, unknown>;

export type FaqEntry = { question: string; answer: string };
export type Crumb = { name: string; url: string };

/**
 * A browser-only converter is a SoftwareApplication, not a WebPage with a form.
 * `price: "0"` plus `browserRequirements` is what makes the free + no-install
 * nature eligible for rich results; omitting the offer makes the whole block
 * ineligible rather than merely incomplete.
 */
export function softwareApplicationLd(input: {
  name: string;
  description: string;
  url: string;
  inLanguage: string;
}): Thing {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: input.name,
    description: input.description,
    url: input.url,
    inLanguage: input.inLanguage,
    applicationCategory: "UtilitiesApplication",
    /* The whole product claim in one field: it runs in the browser, on any OS,
       with no install and no upload. */
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript",
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    publisher: { "@type": "Organization", name: site.name, url: site.url },
  };
}

export function faqPageLd(entries: readonly FaqEntry[]): Thing | null {
  if (entries.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: entries.map((entry) => ({
      "@type": "Question",
      name: entry.question,
      acceptedAnswer: { "@type": "Answer", text: entry.answer },
    })),
  };
}

export function breadcrumbLd(crumbs: readonly Crumb[]): Thing | null {
  if (crumbs.length < 2) return null;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: crumb.url,
    })),
  };
}

/** A category page is a list of tools; say so rather than leaving it bare. */
export function collectionPageLd(input: {
  name: string;
  description: string;
  url: string;
  inLanguage: string;
  items: readonly { name: string; url: string }[];
}): Thing {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: input.name,
    description: input.description,
    url: input.url,
    inLanguage: input.inLanguage,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: input.items.length,
      itemListElement: input.items.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        url: item.url,
      })),
    },
  };
}

export function webSiteLd(input: {
  name: string;
  description: string;
  url: string;
  inLanguage: string;
}): Thing {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: input.name,
    description: input.description,
    url: input.url,
    inLanguage: input.inLanguage,
  };
}

/**
 * Serialize for embedding in a `<script type="application/ld+json">`.
 *
 * `<` is escaped because a translated string containing `</script>` would
 * otherwise end the script element early and inject markup. The escape is
 * valid JSON, so consumers parse it unchanged.
 */
export function serializeLd(data: Thing | readonly Thing[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

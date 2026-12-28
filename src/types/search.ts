import type { IconName } from "@/types/icon";

/**
 * One searchable tool, already localized. Built at BUILD time (one file per
 * locale under `public/search/`) rather than serialized into the page payload,
 * so the catalogue never lands in a page's initial JavaScript. The index is
 * fetched on first interaction with the search box and cached by the browser.
 */
export type SearchRecord = {
  slug: string;
  /** Localized tool title — the highest-weighted match target. */
  title: string;
  /** Localized one-line description — matched, but weighted low. */
  description: string;
  icon: IconName;
  /** Localized category name, shown as a result subtitle. */
  categoryName: string;
  /**
   * Locale-independent match tokens: slug words, accepted/produced file
   * extensions and format aliases. "jpeg", "xlsx" and "csv" are spelled the
   * same in every locale, which is why they live in the registry rather than
   * in 4 message catalogues.
   */
  terms: string[];
  featured: boolean;
};

export type SearchIndex = {
  locale: string;
  /** Bumped when the record shape changes, so a stale cached file is ignored. */
  version: number;
  records: SearchRecord[];
};

/** A scored hit. `score` is only meaningful relative to the same query. */
export type SearchHit = { record: SearchRecord; score: number };

export type Messages = Record<string, unknown>;

/**
 * Deep-merge translations over English.
 *
 * As the catalogue grows, a locale will always be behind on some keys. Merging
 * over English means a missing German tool description renders the English one
 * instead of throwing or printing the raw key. Translation progress becomes
 * additive rather than release-blocking.
 *
 * Lives in its own module with NO runtime imports so that
 * `scripts/build-search-index.mjs` can load it through Node's TypeScript
 * stripping and build the search index from exactly the same merged catalogue
 * the pages render from. A second, subtly different merge in the script is how
 * a locale ends up with English pages and German search results.
 */
export function mergeMessages(base: Messages, override: Messages): Messages {
  const merged: Messages = { ...base };

  for (const [key, value] of Object.entries(override)) {
    const existing = merged[key];
    const bothPlainObjects =
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      existing !== null &&
      typeof existing === "object" &&
      !Array.isArray(existing);

    merged[key] = bothPlainObjects
      ? mergeMessages(existing as Messages, value as Messages)
      : value;
  }

  return merged;
}

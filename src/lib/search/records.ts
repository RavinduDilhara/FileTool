import type { CategoryConfig } from "@/config/categories";
import type { SearchIndex, SearchRecord } from "@/types/search";
import type { ToolConfig } from "@/types/tool";

/**
 * Bump when the record shape changes. Written into every generated file and
 * checked on load, so a browser holding a stale cached index discards it
 * instead of rendering half-populated results.
 */
export const SEARCH_INDEX_VERSION = 1;

/**
 * NOTE: this module and everything it imports must stay TYPE-ONLY in its
 * imports. `scripts/build-search-index.mjs` loads it through Node's native
 * TypeScript stripping, which erases `import type` but cannot resolve the `@/`
 * path alias for a value import. Keeping it type-pure is what lets the build
 * script and the Vitest suite share exactly one copy of this logic.
 */

/**
 * Fold to a comparable form: lower-case, decomposed, diacritics removed.
 *
 * Diacritic folding is what makes the German and French catalogues searchable
 * from an ASCII keyboard: "zusammenfuhren" finds "Zusammenführen", and
 * "francais" finds "français". It is also why the matcher never has to know
 * which locale it is running in.
 */
export function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Split folded text into alphanumeric tokens. */
export function tokenize(value: string): string[] {
  return fold(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0);
}

function unique(tokens: string[]): string[] {
  return [...new Set(tokens)];
}

/**
 * Locale-independent match terms for one tool. These are the tokens a user is
 * most likely to type verbatim ("pdf", "jpg", "xlsx", "merge"), and they match
 * identically in all four locales.
 */
export function termsForTool(tool: ToolConfig): string[] {
  return unique([
    ...tokenize(tool.slug),
    ...tool.acceptedExtensions.flatMap((extension) => tokenize(extension)),
    ...tokenize(tool.outputExtension),
    ...tokenize(tool.processor),
    ...(tool.searchTerms ?? []).flatMap((term) => tokenize(term)),
  ]);
}

type MessageTree = Record<string, unknown>;

/** Read `a.b.c` out of a parsed message catalogue, or `undefined`. */
function messageAt(messages: MessageTree, path: string): string | undefined {
  let node: unknown = messages;
  for (const segment of path.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as MessageTree)[segment];
  }
  return typeof node === "string" ? node : undefined;
}

/**
 * Build the localized index for one locale.
 *
 * Throws on a missing title or category name rather than emitting an empty
 * string: a silently blank search result is far harder to notice in review
 * than a failed build.
 */
export function buildSearchIndex(input: {
  locale: string;
  tools: readonly ToolConfig[];
  categories: readonly CategoryConfig[];
  messages: MessageTree;
}): SearchIndex {
  const { locale, tools, categories, messages } = input;

  const categoryNames = new Map(
    categories.map((category) => [
      category.id,
      messageAt(messages, `categories.${category.id}.name`),
    ]),
  );

  const records: SearchRecord[] = tools.map((tool) => {
    const title = messageAt(messages, `tools.${tool.translationKey}.title`);
    const description = messageAt(
      messages,
      `tools.${tool.translationKey}.description`,
    );
    const categoryName = categoryNames.get(tool.category);

    if (!title || !description) {
      throw new Error(
        `search index (${locale}): missing tools.${tool.translationKey}.title/description`,
      );
    }
    if (!categoryName) {
      throw new Error(
        `search index (${locale}): missing categories.${tool.category}.name`,
      );
    }

    return {
      slug: tool.slug,
      title,
      description,
      icon: tool.icon,
      categoryName,
      terms: termsForTool(tool),
      featured: tool.featured === true,
    };
  });

  return { locale, version: SEARCH_INDEX_VERSION, records };
}

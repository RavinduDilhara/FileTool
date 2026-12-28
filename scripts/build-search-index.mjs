import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { categories } from "../src/config/categories.ts";
import { tools } from "../src/config/tools.ts";
import { defaultLocale, locales } from "../src/i18n/locales.ts";
import { mergeMessages } from "../src/i18n/merge.ts";
import { buildSearchIndex } from "../src/lib/search/records.ts";

/**
 * Emit one search index per locale into `public/search/`.
 *
 * Why a generated static file rather than props on the page:
 *   - The catalogue stays out of every page's initial JavaScript. Serializing
 *     27 localized titles and descriptions into the homepage payload costs a
 *     couple of kB today and grows linearly; a fetched file costs nothing until
 *     the user actually touches the search box, then is cached by the browser.
 *   - It is one request shared by the homepage and all 7 category pages.
 *
 * These `.ts` imports work because Node strips types natively and every module
 * in the chain uses `import type` exclusively for its cross-module types - the
 * `@/` path alias is never resolved at runtime. See the note in records.ts.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "search");

async function readMessages(locale) {
  const path = join(root, "src", "messages", `${locale}.json`);
  return JSON.parse(await readFile(path, "utf8"));
}

await mkdir(outDir, { recursive: true });

const english = await readMessages(defaultLocale);

for (const locale of locales) {
  // Merged over English exactly as `i18n/request.ts` does, so a tool whose
  // translation has not landed yet is searchable by its English title rather
  // than failing the build or indexing an empty string.
  const messages =
    locale === defaultLocale
      ? english
      : mergeMessages(english, await readMessages(locale));

  const index = buildSearchIndex({ locale, tools, categories, messages });
  const file = join(outDir, `${locale}.json`);
  await writeFile(file, JSON.stringify(index), "utf8");
  console.log(
    `search index: ${locale} -> public/search/${locale}.json (${index.records.length} tools)`,
  );
}

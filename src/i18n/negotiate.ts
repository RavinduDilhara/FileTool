/**
 * Browser-language negotiation for `/`.
 *
 * There is no server and no middleware, so `Accept-Language` is unavailable:
 * detection has to happen in the browser from `navigator.languages`. This
 * module has NO runtime imports so `scripts/postbuild.mjs` can load it through
 * Node's TypeScript stripping and emit a matching inline script, the same trick
 * the search index builder uses.
 */

/**
 * Where the visitor's explicit choice is stored.
 *
 * A dedicated key holding a bare locale string, deliberately NOT part of the
 * Zustand `file-tools-prefs` blob: the 10-line script inlined into `/` has to
 * read it before any JavaScript bundle loads, and teaching that script the
 * store's `{state:{...},version:n}` envelope would couple a build artefact to a
 * library's persistence format.
 */
export const LOCALE_STORAGE_KEY = "file-tools-locale";

/**
 * Pick the best available locale for a list of preferred language tags.
 *
 * Tags are tried in the order the browser gives them, which is already the
 * user's preference order. For each tag an exact match wins, then the base
 * language: `de-AT` finds `de`, `pt-BR` finds nothing and yields to the next
 * tag rather than to the fallback.
 */
export function pickLocale<T extends string>(
  preferred: readonly string[],
  available: readonly T[],
  fallback: T,
): T {
  const lower = available.map((locale) => locale.toLowerCase());

  for (const raw of preferred) {
    const tag = raw.trim().toLowerCase();
    if (tag === "") continue;

    const exact = lower.indexOf(tag);
    if (exact !== -1) return available[exact] as T;

    const base = tag.split("-")[0];
    if (base !== undefined && base !== tag) {
      const partial = lower.indexOf(base);
      if (partial !== -1) return available[partial] as T;
    }
  }

  return fallback;
}

/**
 * The same decision, as a self-contained script for the static `/` page.
 *
 * Inlined rather than bundled, and deliberately NOT a React effect: it runs
 * while the HTML is still parsing, so the visitor never sees a flash of the
 * fallback page before being moved. A `useEffect` version would paint first.
 *
 * It guards on the path being exactly `/`. The same markup also serves genuine
 * dead URLs, and bouncing `/typo` to the homepage would hide a real 404 from
 * the visitor and from a crawler.
 *
 * It reads `window` from a parameter so the unit test can run it against a fake
 * one and assert it agrees with `pickLocale`; in the page it is wrapped in an
 * IIFE that passes the real `window`.
 */
export function redirectSnippetBody(
  available: readonly string[],
  fallback: string,
): string {
  return `
if (window.location.pathname !== "/") return;

var available = ${JSON.stringify(available)};
var fallback = ${JSON.stringify(fallback)};
var stored = null;
try { stored = window.localStorage.getItem(${JSON.stringify(LOCALE_STORAGE_KEY)}); } catch (e) { stored = null; }

var target = null;
if (stored && available.indexOf(stored) !== -1) {
  target = stored;
} else {
  var nav = window.navigator || {};
  var preferred = nav.languages && nav.languages.length ? nav.languages : (nav.language ? [nav.language] : []);
  for (var i = 0; i < preferred.length && target === null; i++) {
    var tag = String(preferred[i]).trim().toLowerCase();
    if (!tag) continue;
    for (var j = 0; j < available.length; j++) {
      if (available[j].toLowerCase() === tag) { target = available[j]; break; }
    }
    if (target !== null) break;
    var base = tag.split("-")[0];
    if (base && base !== tag) {
      for (var k = 0; k < available.length; k++) {
        if (available[k].toLowerCase() === base) { target = available[k]; break; }
      }
    }
  }
  if (target === null) target = fallback;
}

window.location.replace("/" + target + "/");
`.trim();
}

/** The snippet wrapped ready for a `<script>` tag. */
export function redirectScript(
  available: readonly string[],
  fallback: string,
): string {
  return `(function(window){${redirectSnippetBody(available, fallback)}})(window);`;
}

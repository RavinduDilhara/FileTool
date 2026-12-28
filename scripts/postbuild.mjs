import { writeFile, access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { defaultLocale, locales, localeNames } from "../src/i18n/locales.ts";
import { redirectScript } from "../src/i18n/negotiate.ts";

/**
 * `output: "export"` with `localePrefix: "always"` produces /en, /de, /fr, /es
 * but no "/". Middleware can't fill that gap on static hosting, so emit a root
 * document that picks the visitor's language in the browser and sends them
 * there.
 *
 * This is why `public/_redirects` no longer rewrites `/`: a host-level 302 to
 * `/en/` would fire first and force English on everyone, which is exactly the
 * decision this page exists to make properly.
 *
 * The negotiation script is generated from `src/i18n/negotiate.ts` rather than
 * written out here, so the inlined copy and the `pickLocale` the app uses can
 * never disagree - a test runs the generated script against a fake `window`
 * and asserts it matches.
 */
const OUT = "out";

await access(OUT);

const links = locales
  .map(
    (locale) =>
      `      <a href="/${locale}/" style="display:inline-block;margin:0 .5rem .5rem 0;padding:.5rem 1rem;border:1px solid #cbd5e1;border-radius:.375rem;color:#334155;text-decoration:none">FileTools &middot; ${localeNames[locale]}</a>`,
  )
  .join("\n");

const html = `<!doctype html>
<html lang="${defaultLocale}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>FileTools</title>
    <link rel="canonical" href="/${defaultLocale}/">
    <meta name="robots" content="noindex">
    <script>${redirectScript(locales, defaultLocale)}</script>
    <noscript><meta http-equiv="refresh" content="0; url=/${defaultLocale}/"></noscript>
  </head>
  <body style="font-family:system-ui,sans-serif;margin:0;padding:4rem 1rem;max-width:40rem;margin-inline:auto">
    <h1 style="font-size:1.5rem">FileTools</h1>
    <p style="color:#475569">Choose a language to continue.</p>
    <nav>
${links}
    </nav>
  </body>
</html>
`;

await writeFile(join(OUT, "index.html"), html, "utf8");
console.log(
  `postbuild: wrote ${OUT}/index.html (language-negotiating, ${locales.length} locales)`,
);

/**
 * Every exported page must be a complete document.
 *
 * `<html>` and `<body>` live in `[locale]/layout.tsx` so that `lang` can vary
 * per locale, which means any route bypassing that layout has to supply them
 * itself. When `app/not-found.tsx` was missing, the build still succeeded and
 * quietly emitted a `404.html` whose first tag was a `<script>`. A build that
 * produces invalid HTML should fail, not pass.
 */
async function* htmlFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(full);
    else if (entry.name.endsWith(".html")) yield full;
  }
}

const malformed = [];
let checked = 0;

for await (const file of htmlFiles(OUT)) {
  checked += 1;
  const html = await readFile(file, "utf8");
  if (!/<html[\s>]/i.test(html) || !/<body[\s>]/i.test(html)) {
    malformed.push(file);
  }
}

if (malformed.length > 0) {
  console.error(
    `postbuild: ${malformed.length} page(s) missing <html>/<body>:\n  ` +
      malformed.join("\n  "),
  );
  process.exit(1);
}

console.log(`postbuild: ${checked} pages checked, all have <html> and <body>`);

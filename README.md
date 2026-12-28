# FileTools

Browser-only file conversion platform. Next.js 16 (App Router) · TypeScript ·
Tailwind 4 · next-intl · static export. No backend, no database, no accounts —
files never leave the device.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the design and the reasoning.

## Commands

```bash
npm run dev        # http://localhost:3000/en  (note: "/" 404s in dev, see below)
npm run build      # static export to out/
npm run start      # serve out/ locally
npm run typecheck
npm run lint       # includes the enforced component-layering rules
npm test           # processor, catalogue, search and SEO unit tests
npm run generate   # copy the pdf.js worker + build the search indexes
```

`generate` runs automatically before `dev`, `build` and `test`. It writes
`public/vendor/pdf.worker.min.mjs` and `public/search/<locale>.json`; both are
generated artifacts and are `.gitignore`d.

`NEXT_PUBLIC_SITE_URL` must be set at build time for correct canonical and
`hreflang` URLs. Without it they fall back to `https://example.com`.

`/` has no route of its own (locale prefixes are always on). It serves a page
that picks the visitor's language from `navigator.languages` and redirects —
written by `scripts/postbuild.mjs` in production, and rendered by
`app/not-found.tsx` in dev. A choice made with the language switcher is
remembered and wins over the browser. Visible locale links are the
no-JavaScript path.

`app/not-found.tsx` renders its own `<html>`/`<body>`, because the root layout
deliberately does not — see ARCHITECTURE.md. `postbuild` fails the build if any
exported page is missing a document element.

## Adding a tool

1. Write `src/lib/processors/<category>/<name>.ts` implementing `Processor`.
2. Register the dynamic import and its runtime in
   `src/lib/processors/registry.ts`.
3. Add a `ToolConfig` entry to `src/config/tools.ts`.
4. Add `tools.<translationKey>.{title,description}` to all four files in
   `src/messages/`, and point `contentKey` at an existing content family — that
   one key supplies both `howTo.<key>.*` and `faq.<key>.*`. Reuse shared
   `settings.<name>.label` keys; only add new ones for genuinely new options.
   Add `searchTerms` only for technical aliases that are untranslated in every
   locale (`minify`); accepted extensions are indexed automatically.
5. Add a unit test in `tests/processors/`.

`npm test` fails if a referenced message key is missing, if a select's default
isn't one of its options, if a locale drifts from English, if a content family
has no FAQ pairs, if a tool ends up with no related-tool links, if the sitemap
and the category route disagree about which categories exist, or if a processor
ends up unreachable from the UI — so most mistakes here surface before review.

Nothing else to do for SEO: the tool page, category page, sitemap, `hreflang`,
breadcrumbs, JSON-LD and the search index are all derived from the registry.

No new React components. If you find yourself editing `<ToolRunner>` to make a
tool work, the abstraction has leaked — fix it there, not with a special case.

Write the processor for ONE unit of work. Set `multiple: true` only if the
processor genuinely takes many files in a single run (it combines them, or it
loops internally). Otherwise leave it off and the batch queue runs your
one-file processor once per selected file, with per-file progress, per-file
error reporting and a ZIP of the results — none of which your processor sees.

## Layout

```
src/
├── app/
│   ├── sitemap.ts              static sitemap.xml  (force-static)
│   ├── robots.ts               static robots.txt   (force-static)
│   └── [locale]/               routes: template + page, composes only
│       ├── _components/        single-route sections
│       ├── category/[slug]/    one page per populated category
│       └── tools/[slug]/       the one dynamic tool page
├── components/
│   ├── ui/                    primitives, zero app knowledge
│   ├── common/                composed, still tool-agnostic
│   └── tools/                 knows ToolConfig / useToolRun
├── config/                    tool registry, categories, site
├── hooks/use-tool-run.ts      the run state machine
├── i18n/                      routing, request config, navigation
├── lib/
│   ├── processors/            the processing engine + lazy map
│   ├── worker/                generic Comlink runner + dispatch
│   ├── run/batch.ts           the batch queue (injected runner)
│   ├── files/                 validation, download, zip, table slicing
│   ├── pdf/worker.ts          the one place pdf.js workerSrc is set
│   ├── search/                index builder + pure ranking
│   ├── seo/                   canonical/hreflang URLs, JSON-LD
│   └── content/               FAQ collection
├── messages/                  en · de · fr · es
├── store/prefs.ts             the only persisted store
└── types/                     processor, tool, run, icon contracts
```

Import direction (`ui → common → tools → app`) is enforced by
`eslint-plugin-boundaries`, not convention.

## Status

**Phase 0 — foundation.** Static export across 4 locales, the processor
contract, lazy processor map, generic Comlink worker with cooperative cancel,
`useToolRun`, reusable tool UI, schema-driven settings, validation, download and
preview, enforced layering.

**Phase 1 — catalogue.** 27 tools over 19 processors, 114 static pages, all four
locales at full parity, 131 unit tests.

| Category | Tools |
|---|---|
| PDF | merge, split, rotate, delete pages, extract pages, JPG/PNG/image to PDF, PDF to JPG, PDF to PNG |
| Image | JPG↔PNG, WebP→JPG, JPG/PNG→WebP, converter, compressor, resizer |
| Excel | Excel→CSV, Excel→JSON, CSV→Excel, JSON→Excel |
| CSV | CSV→JSON, JSON→CSV |
| Text | JSON formatter, Base64 encoder, Base64 decoder |

Verified: `npm test` (131 passed), `npm run typecheck`, `npm run lint`,
`npm run build` (114 pages), and per-page bundle checks confirming pdf-lib,
SheetJS and pdf.js stay out of every initial page load.

**Phase 2 — site shell & SEO.** Tool search, category routes, FAQ and
related-tools blocks, `sitemap.xml`, `robots.txt` and JSON-LD. 136 static pages,
278-key parity across all four locales, 177 unit tests.

- **Search** — a build-time index per locale (`public/search/<locale>.json`),
  fetched on first interaction so a visitor who never searches downloads
  nothing. Hand-written ranking: AND semantics across tokens, title above
  description, diacritic folding, one-edit typo tolerance gated at 4+
  characters. No Fuse.js.
- **Category routes** — `/{locale}/category/{slug}/` for each of the five
  populated categories, with `CollectionPage` + `BreadcrumbList` JSON-LD.
- **Per-tool content** — two family FAQ pairs plus three universal ones, with
  `FAQPage` JSON-LD built from the same list the page renders.
- **Related tools** — derived from shared processor › content family ›
  category, so no tool page is an orphan.

Verified: `npm test` (177 passed), `npm run typecheck`, `npm run lint`,
`npm run build` (136 pages, 132 sitemap URLs). Homepage initial JS went 201 →
205 kB gzipped (the search island); category pages ship 201 kB with no client
island; pdf-lib, SheetJS and pdf.js still appear on no initial page load. The
built HTML was checked for correct canonicals, `hreflang`, JSON-LD types,
rendered FAQ copy and plural forms, with no raw translation keys leaked.

One real bug this phase fixed: canonical and `hreflang` URLs had no trailing
slash while `trailingSlash: true` serves the pages at slashed URLs, so every
canonical in Phase 1 pointed at a redirect.

**Still not verified in a real browser.** Unit tests and the static build cover
the pure logic and the generated HTML, but the Comlink worker round-trip,
`OffscreenCanvas` image work, pdf.js nested-worker rendering, drag-and-drop,
cancellation, download, the search box's fetch and keyboard navigation, and now
`zipSync` from a click, pdf.js canvas rendering and the batch queue end to end
have never executed in a browser. The pure logic beneath each of those is
unit-tested and the static build is checked, which is not the same thing.

**Phase 3 — batch & preview.** Every tool now accepts a multi-file selection,
results download as one ZIP, and PDF and spreadsheet outputs have real previews.
223 unit tests, 289-key parity.

- **Batch queue** (`lib/run/batch.ts`) — a multi-file selection becomes a queue
  of single-processor runs. **No processor changed.** Sequential (peak memory is
  what fails a browser-only converter), one bad file does not fail the batch,
  and cancelling keeps what already finished. The runner is injected, so the
  queue is covered by 16 tests with no worker and no browser.
- **ZIP** (`lib/files/zip.ts`) — fflate rather than JSZip (~8 kB vs ~95 kB),
  storing already-compressed formats instead of deflating them. Replaces a loop
  of downloads spaced 300 ms apart, which browsers silently blocked past the
  first few.
- **Previews** — pdf.js renders page 1 to a canvas (so it works on mobile, which
  `<object type="application/pdf">` did not); CSV gets a parsed table; xlsx gets
  one too, behind a button, because its parser is ~400 kB.

Verified: `npm test` (223 passed), `npm run typecheck`, `npm run lint`,
`npm run build` (135 pages). Homepage initial JS unchanged at 205 kB gzipped,
tool pages 214 kB; fflate, pdf.js and SheetJS are each in their own lazy chunk
and **referenced by zero pages' initial load** (asserted against the built HTML).
The ZIP is covered by a byte-for-byte round trip through `unzipSync`, including
a convert → zip → unzip → preview path.

Two bugs this phase avoided, both documented in ARCHITECTURE.md: `getDocument`
detaches the buffer it is handed (so the preview would have emptied the
download), and duplicate output names silently overwrote each other inside an
archive.

Known gaps carried forward: `word` and `other` are still empty categories, and
nothing has run in a browser.
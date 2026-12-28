# Architecture

A fully static, browser-only file conversion platform. No backend, no database,
no accounts. Every conversion runs on the user's device.

## The six systems

1. **Tool registry** (`src/config/tools.ts`) — pure data. Slug, category,
   accepted formats, processor id, settings schema. No user-visible strings.
2. **Reusable tool interface** (`src/components/tools/`) — one upload → settings
   → run → preview → download experience, driven entirely by a `ToolConfig`.
   `src/lib/run/batch.ts` sits between it and the engine, turning a multi-file
   selection into a queue of single-processor runs.
3. **Processing engine** (`src/lib/processors/`) — independent functions, one per
   operation, all implementing the same `Processor` contract.
4. **File management** (`src/lib/files/`) — validation, byte formatting,
   downloads, object-URL lifecycle.
5. **SEO & navigation** (`src/app/[locale]/`, `src/lib/seo/`) — static pages per
   tool and per category per locale, with canonical, `hreflang`, breadcrumbs,
   JSON-LD, `sitemap.xml` and `robots.txt` all generated from the registry.
6. **Search** (`src/lib/search/`) — a build-time index per locale, fetched on
   first interaction and ranked by a pure matcher.

## The processor contract

`src/types/processor.ts` is the keystone. Every operation is:

```ts
run(input: { files: File[]; options: TOptions }, ctx: ProcessorContext)
  => Promise<ProcessorResult>
```

Because the shape never varies, progress reporting, cancellation, worker
dispatch, validation and (later) batch mode are written once. Adding a tool is
one registry entry plus one processor file — **no new React components**. Phase 1
added 25 tools and 17 processors without touching `<ToolRunner>`.

Registry entries are **not 1:1 with processors**. `jpg-to-png`, `png-to-jpg`,
`webp-to-jpg`, `jpg-to-webp`, `png-to-webp` and `image-converter` are six
indexable pages with six search intents over one `imageConvert` code path.
`ProcessorResult.files` is a list, so tools that fan out (split, pdf-to-image,
batch image work) needed no special casing.

Processors are UI-agnostic: they throw and warn with *translation keys*
(`errors.invalidJson:<detail>`), parsed in one place by
`src/lib/message-keys.ts`.

## Settings and copy scale sub-linearly

Two things stop 27 tools becoming 27x the strings:

- **Shared setting labels.** `<SettingsPanel>` resolves `settings.<name>.label`
  first and only falls back to `tools.<key>.settings.<name>` when a tool means
  something genuinely different by `pages` or `quality`.
- **Shared how-to text.** `ToolConfig.howToKey` points at one of nine `howTo.*`
  messages; tools in a family give the same instructions.

The result is 210 keys per locale for 27 tools, all four locales at full parity.
`tests/processors/messages.test.ts` enforces that: no missing keys, no stray
keys, matching ICU placeholders, and a guard against a locale being left as an
English copy. `catalogue.test.ts` separately asserts every setting, select
option and placeholder a registry entry references actually exists in `en.json`.

`i18n/request.ts` deep-merges each locale over English, so a key added ahead of
its translation renders English rather than throwing. Translation progress is
additive, never release-blocking.

## Lazy processor map

`src/lib/processors/registry.ts` maps id → `() => import(...)`. No converter
library is ever in the shared chunk. Verified: `pdf-lib` sits in its own chunk
referenced by neither the homepage nor the merge-pdf page's initial HTML — it is
fetched when the user actually runs the tool.

`processorRuntimes` is declared *statically beside* the loaders, because the main
thread must know worker-vs-main **without importing the module** — importing it
to read `.runtime` would defeat the whole split. A test asserts the two agree.

Verified after Phase 1: pdf-lib, SheetJS and pdf.js each sit in their own
~450 kB chunk, and **none of them appears in any page's initial load**. The
homepage still ships 201 kB gzipped with 27 tools — the same as with 2.

## One generic worker

`src/lib/worker/runner.worker.ts` receives `{ processorId, files, options }` and
dynamic-imports the processor inside the worker. Per-category workers
(`pdf.worker`, `image.worker`, …) would duplicate the progress/abort/transfer
plumbing once per category.

- RPC via **Comlink**; progress is a `Comlink.proxy` callback, never awaited.
- `File` objects are passed straight in (structured-cloneable) so a 200 MB input
  is never read into main-thread memory just to post it.
- Output buffers are `Comlink.transfer`red, not copied.
- **Cancellation is cooperative**: `cancel()` is a separate Comlink call on the
  same worker. The in-flight `run` is suspended on I/O, so the message is handled
  immediately and the processor's next `throwIfAborted` rejects the original
  promise. A 2-second `terminate()` fallback covers libraries that never yield.

## Batching

Every tool accepts a multi-file selection. No processor was changed to make that
true.

`planBatch` splits a selection into units of work, keyed off the existing
`multiple` flag (read through `acceptsManyFiles`):

| `multiple` | Units of work | Examples |
|---|---|---|
| `true` | one run with the whole selection | merge PDF (combines), the image tools (already loop internally, hence "image 3 of 12") |
| falsy | one run per file | split PDF, Excel to CSV, JSON formatter |

Derived from one field rather than added as a second: two flags encoding one
fact is how they end up disagreeing.

`runBatch` then executes the plan, and three of its decisions are load-bearing:

- **Sequential, not parallel.** Peak memory is what fails a browser-only
  converter; N parallel runs hold N inputs plus N outputs at once. The worker is
  single-threaded anyway, so concurrency would buy queueing overhead rather than
  throughput.
- **One bad file does not fail the batch.** Each item is caught individually and
  the caller gets the outputs that succeeded *and* the failures, labelled by
  input file name. Losing nineteen good conversions to one corrupt input is the
  behaviour this exists to prevent. `RunState` therefore carries `failures` and
  a `summary` — "done" is no longer binary.
- **Cancelling keeps what finished.** An abort returns the completed outputs
  with `aborted: true` instead of discarding the work.

`run` is **injected** into `runBatch`, which is the whole reason the queue is
unit-testable: 16 tests cover ordering, partial failure, abort-mid-queue,
warning de-duplication and progress aggregation with a fake runner, no worker
and no browser.

Validation moved with it. `validateSelection` now checks ONE unit of work, so a
processor's `maxFiles: 1` applies per run rather than rejecting a valid batch of
twenty single-file runs. The old `errors.singleFileOnly` message is gone because
no tool rejects a multi-file selection any more.

Output names are de-duplicated (`report.csv`, `report (2).csv`). Two inputs with
the same name produce the same output name, which previously collided as a React
key and, worse, silently overwrote the earlier entry inside the ZIP.

## Downloads

One ZIP, built by **fflate** — ~8 kB against JSZip's ~95 kB, no dependencies,
and per-entry compression control, which is the part that matters:

- Already-compressed MIME types (JPEG, PNG, WebP, PDF, zip, audio, video) are
  **stored**, not deflated. Re-compressing a JPEG burns CPU to save a fraction
  of a percent, and it is the case this tool hits most often.
- Text is deflated at level 6, dropping to level 1 past 32 MB so that
  `zipSync` cannot block the main thread for long.

`zipSync` runs on the calling thread on purpose. Moving it into the worker would
mean either transferring the outputs back — detaching the buffers the preview
and the per-file download buttons still need — or copying them, doubling peak
memory. Storing pre-compressed data makes the common case a memcpy, which is the
cheaper trade.

It replaced a loop of `downloadOutput` calls spaced 300 ms apart. Browsers block
rapid successive downloads, so that version silently lost files past the first
few, with no way for the user to know which.

## Previews

Four viewers, each dynamically imported from `preview/index.tsx`, which holds no
viewer imports of its own — a static import there would collapse all four into
one chunk and undo the split.

| Output | Viewer | Cost |
|---|---|---|
| PDF | `PdfPreview` — page 1 on a canvas + page count | pdf.js, ~440 kB, after a PDF result exists |
| image | `BlobPreview` — object URL on an `<img>` | none |
| CSV / TSV | `TablePreview` — papaparse | ~20 kB, automatic |
| xlsx / xls | `TablePreview` — SheetJS, **behind a button** | ~400 kB, only if asked |

`<object type="application/pdf">` is gone: it renders nothing on most mobile
browsers and hands control to a plugin on the rest.

Table previews are **capped, not virtualized** (50 rows x 20 columns, 512 kB of
bytes read). A preview answers one question — do the columns and first rows look
right? — and virtualizing would mean parsing the whole output into memory
alongside the output itself to render rows nobody scrolls to.

The CSV and workbook parsers live in two modules (`tabular-csv.ts`,
`tabular-sheet.ts`) so the CSV chunk never reaches SheetJS, and the CSV parser is
imported inline in the effect rather than behind a shared helper for the same
reason. Both are plain functions over bytes, so both are unit-tested in Node.

## Third-party notes that are not optional

- **SheetJS comes from `https://cdn.sheetjs.com`, not npm.** The npm `xlsx`
  package is frozen at 0.18.5 with prototype-pollution and ReDoS advisories.
  Do not "fix" the dependency by running `npm install xlsx`.
- **`XLSX.read` sniffs formats and falls back to parsing arbitrary text** as a
  one-cell sheet, so a .xlsx full of garbage returns a nonsense workbook instead
  of failing. `readWorkbook` checks the container signature (ZIP for xlsx, OLE2
  for xls) first. This was caught by a test, not by review.
- **`json_to_sheet` takes its header from the first record only**, silently
  dropping columns that first appear later. `workbookFromRecords` passes the
  union of keys explicitly.
- **pdf.js spawns its own worker**, so `pdfToImage` runs a *nested* worker
  (Chrome 69+, Firefox 55+, Safari 16.4+). Its worker file is copied into
  `public/vendor/` by `scripts/copy-pdf-worker.mjs`, wired to `predev`,
  `prebuild` and `pretest`, and referenced by absolute URL — bundlers don't
  resolve package specifiers inside `new URL(..., import.meta.url)`.
- **`btoa`/`atob` are not used.** They operate on latin-1 code units and corrupt
  any byte above 0x7F; `lib/processors/text/base64.ts` works on raw bytes and is
  tested against the RFC 4648 vectors and all 256 byte values.
- **`ImageBitmap.close()` is called in a `finally`.** Decoded pixels live
  outside the JS heap and GC is too lazy to keep a 30-image batch inside a
  phone's memory ceiling.
- **`pdfjs.getDocument({ data })` DETACHES the buffer it is given** when it
  hands the data to its worker. `PdfPreview` passes `output.data.slice()`; the
  original is still needed by the download button and the ZIP. Without the copy
  the preview works and the download silently produces an empty file.
- **`loadPdfJs()` in `lib/pdf/worker.ts` is the only place `workerSrc` is set.**
  There are now two callers in different threads — the `pdfToImage` processor
  (nested worker) and the result preview (main thread) — and setting it in only
  one of them fails at runtime, in one of them.

## Search

Three parts, deliberately separated.

**`scripts/build-search-index.mjs`** writes `public/search/<locale>.json` at
build time (one file per locale, ~6 kB each). Those files are generated, not
committed, and `.gitignore`d.

**Why a fetched file instead of props.** The homepage already goes to some
length to keep the catalogue off the client (`messages={{}}`). Serializing 27
localized titles into the page payload would undo that, and grows linearly with
the catalogue. The index costs nothing until the user touches the search box,
then the browser caches it, and the same file serves the homepage and all five
category pages.

**How the script imports TypeScript.** Node strips types natively, so the
script imports `src/config/tools.ts` directly. This works only because every
module in that chain uses `import type` exclusively for cross-module types — the
`@/` alias is never resolved at runtime. That constraint is what forced two
small splits, both of which are improvements in their own right:

- `src/i18n/locales.ts` — the locale list, with no runtime imports.
  `routing.ts` re-exports it, so application code still imports from
  `@/i18n/routing`.
- `src/i18n/merge.ts` — the English-fallback deep-merge, now shared by
  `i18n/request.ts` and the index builder. The script merges over English
  *exactly* as the pages do; a second, subtly different merge is how a locale
  ends up with English pages and German search results.

`src/lib/search/records.ts` carries a comment saying so. Adding a value import
there breaks the build script, not the type-check.

**Ranking** (`src/lib/search/match.ts`) is hand-written rather than Fuse.js:
~150 lines, no dependency, fully unit-testable in Node, and ranking we control.
Three decisions matter:

- **Tokens are ANDed.** `"excel csv"` must match both, so two-format queries
  land on the right converter instead of returning everything mentioning Excel.
- **Title beats description.** Typing `"pdf"` should not surface *CSV to Excel*
  because its description mentions PDF.
- **Typo tolerance is last and length-gated.** A bounded one-edit walk, only for
  tokens of 4+ characters — `"pdq"` is one edit from `"pdf"` and far too short
  to guess from.

Matching is diacritic-folded, which is what makes the translated catalogues
searchable from an ASCII keyboard: `zusammenfuhren` finds *Zusammenführen*.
File extensions and format aliases live in the registry rather than in four
catalogues, because `xlsx` and `jpeg` are spelled the same in every locale —
that is the whole reason `"xlsx"` works against the German index.

## SEO

Everything is derived from the registry; nothing is hand-maintained per tool.

| Artifact | Source | Note |
|---|---|---|
| canonical + `hreflang` | `lib/seo/urls.ts` | Every locale lists all four plus `x-default` |
| `sitemap.xml` | `app/sitemap.ts` | 132 URLs = 4 locales x (home + 5 categories + 27 tools) |
| `robots.txt` | `app/robots.ts` | Disallows `/search/` and `/vendor/` — data, not pages |
| JSON-LD | `lib/seo/structured-data.ts` | `SoftwareApplication`, `FAQPage`, `BreadcrumbList`, `CollectionPage`, `WebSite` |
| FAQ copy | `faq.<contentKey>.*` + `faq.shared.*` | Family questions first, then the three universal ones |
| Related tools | `relatedTools()` in `config/tools.ts` | Derived, not curated |

**The trailing slash is added by us, not next-intl.** `getPathname` returns
`/de/tools/merge-pdf` while `trailingSlash: true` makes the export emit
`de/tools/merge-pdf/index.html`, which hosts serve at the slashed URL and
*redirect* the unslashed one to. A canonical pointing at a redirect is a
self-inflicted wound, so `localePath()` normalises once for canonicals,
`hreflang` and the sitemap alike. This was a live bug in Phase 1, caught by the
first test written against the helper.

**`sitemap.ts` and `robots.ts` need `export const dynamic = "force-static"`.**
Metadata routes are Route Handlers underneath, and `output: "export"` refuses to
pre-render one that isn't explicitly declared static — the build fails outright
rather than silently omitting the file.

**Related tools are derived, not curated.** A hand-written `related: []` on 27
entries would be 27 lists to keep in sync, and the first tool added to a new
family would be an orphan nobody links to. Relatedness scores shared processor
above content family above category, because the shared-processor siblings are
the true inverses a user wants next (*PNG to JPG* from *JPG to PNG*). A test
asserts every tool has at least one outbound link.

**FAQ entries are numbered keys, not a JSON array.** An array would need
`t.raw` (losing ICU formatting) and would make the message-parity test — which
flattens the catalogue to dotted paths — blind to a locale that dropped an
entry. `collectFaqEntries` probes `q1/a1, q2/a2, …` with `has()` and stops at
the first gap, so the catalogue stays the single source of truth for *how many*
questions a family answers.

**Empty categories get no page.** `word` is in the registry so the type and
navigation exist ahead of Phase 4, but an indexable page listing zero tools is
thin content competing with the homepage for the same query. The category route,
the nav and the sitemap all filter on the same condition, and a test asserts the
sitemap and the route agree.

The visible FAQ and the `FAQPage` JSON-LD are built from one list. Structured
data that disagrees with the rendered page is a manual action, not a missed
opportunity.

## Component layering

Not atomic design. Three layers, organized by ownership and reuse:

| Layer | Path | Rule |
|---|---|---|
| Primitives | `components/ui/` | Zero app knowledge |
| Composed | `components/common/` | Composes `ui/`, still tool-agnostic |
| Feature | `components/tools/` | Knows `ToolConfig` / `useToolRun` |
| Template + page | `app/[locale]/` | Composes; never implements |
| Single-route sections | `app/[locale]/_components/` | Graduates to `components/` on the **second** consumer |

**Placement test:** does it import from `config/`, `types/tool.ts`, or a hook?
No + no repo children → `ui/`. No, but composes `ui/` → `common/`. Yes → `tools/`.

This is enforced by `eslint-plugin-boundaries` in `eslint.config.mjs`, not by
discipline. Verified: adding `import { tools } from "@/config/tools"` to
`components/ui/button.tsx` fails lint with
*"no policy allowing dependencies from elements of type 'ui' to type 'config'"*.

## Server/client boundary

`"use client"` sits on `<ToolRunner>` and **nowhere above it**. Page shell,
headings, how-to copy, FAQ and footer are Server Components and ship as pure
HTML — the thing that matters when 100+ SEO landing pages share one runner.

Message catalogues are scoped per page, not global: the root layout passes
`messages={{}}` (locale context only), and the tool page provides just the shared
UI slices plus *its own* tool entry. Verified: `/en/` contains no uploader
strings, and `/en/tools/merge-pdf/` contains no JSON-formatter strings.

Icons use an **explicit map** (`components/common/icon.tsx`), never
`import { icons } from "lucide-react"` — the barrel pulled ~700 kB of icons onto
the homepage. `IconName` lives in `types/icon.ts` so `types/` need not import
from `components/`; the map is typed `Record<IconName, LucideIcon>`, so a name
without an icon is a compile error.

## What is testable, and what is not

`OffscreenCanvas` and `createImageBitmap` don't exist in Node, so image
processors are split deliberately: all geometry, format and naming logic lives
in `image/geometry.ts` (pure, fully tested) and the canvas calls stay in a thin
`image/canvas.ts` wrapper. The same applies to `pdfToImage`. Those wrappers, and
the worker round-trip, are the parts that still need a real browser.

The same split is why the Phase 3 work is testable at all. Orchestration is
separated from the platform it orchestrates: `runBatch` takes its runner as an
argument, zipping and table-slicing are plain functions over `Uint8Array`, and
all three run in the node test environment. What is left needing a browser is
exactly the irreducible part — `zipSync` being triggered from a click, pdf.js
rendering to a canvas, and the download anchor.

## State

- **Per-run** → `useToolRun()`, a reducer FSM:
  `idle → ready → running → done | error | cancelled`. `done` carries
  `outputs`, `failures` and a `summary`, because a 20-file batch can finish with
  18 outputs, 2 failures and a cancellation and the UI has to say so. A run that
  produced NO output is an `error`, not a partial success.
- **File objects live in a `useRef` Map, never in React state.** Only metadata is
  rendered, so re-renders never retain or copy file contents.
- **Cross-page preferences** → `store/prefs.ts` (Zustand + persist). The only
  persisted store. Theme, favorites, recents. **Never** file contents —
  localStorage is not a file store.
- Object URLs are written straight to the DOM node and revoked in effect
  cleanup; a leaked URL pins the whole output buffer.

## Localization

`next-intl` with `localePrefix: "always"`. **Mandatory for static export:**
`setRequestLocale(locale)` in *every* page and layout under `[locale]` — miss it
in one and that page silently renders in the default locale.

No middleware: it does not run on static hosting, so there is no
`Accept-Language` to read. **Language detection happens in the browser.**

`scripts/postbuild.mjs` writes `out/index.html` for `/`, carrying an inline
script that reads `navigator.languages`, matches it against the locale list and
`location.replace`s to the right prefix. Three details earn their place:

- **Inline, not a React effect.** It runs while the HTML is still parsing, so
  there is no flash of the fallback page before the visitor is moved.
- **Guarded on `pathname === "/"`.** The same markup also serves genuine dead
  URLs (it is `404.html`), and bouncing `/typo` to the homepage would hide a
  real 404 from the visitor and from a crawler.
- **`public/_redirects` no longer rewrites `/`.** A host-level 302 to `/en/`
  would fire first and force English on everyone, which is precisely the
  decision this page exists to make properly.

An explicit choice from the language switcher outranks the browser: it is
written to a dedicated `file-tools-locale` key holding a bare string, NOT into
the Zustand `file-tools-prefs` blob, because the inline script has to read it
before any bundle loads and should not have to know a library's persistence
envelope.

The script is generated by `redirectScript()` in `src/i18n/negotiate.ts`, the
same module that exports the `pickLocale` the app uses. A test runs the
generated script against a fake `window` and asserts it agrees with `pickLocale`
case for case, so the inlined copy cannot drift.

`localStorage` access is wrapped in try/catch: Safari in private mode throws
rather than returning null, which would otherwise break the redirect entirely.

One consequence of `output: "export"` worth knowing before debugging it:
requesting a param that is not in `generateStaticParams` throws in dev rather
than rendering a not-found, because there is no server that could render it on
demand. `/en/tools/nope` is a 500 in dev and `404.html` in production. The
`notFound()` calls in those pages are type guards, not a runtime path.

**`<html>` and `<body>` live in `[locale]/layout.tsx`, not in the root layout**,
because `lang` has to vary per locale and one root layout cannot express that.
The consequence is easy to miss: every route that bypasses that layout must
render the document tags itself. `app/not-found.tsx` does, and it has to —
without it Next 16 throws *"Missing &lt;html&gt; and &lt;body&gt; tags in the
root layout"* on `/` in dev, and the export emits a `404.html` whose first tag
is a `<script>`. The build did not complain, so `postbuild` now asserts that
every exported page has an `<html>` and a `<body>` and fails if one does not.

Slugs are identical across locales (`/de/tools/merge-pdf`), which is what lets
the language switcher keep the visitor on the equivalent page.

Dynamic keys (`tools.${translationKey}.title`, `faq.${contentKey}.q1`) go
through `useDynamicTranslations()` in `src/i18n/dynamic.ts`, or
`getDynamicTranslations()` in `src/i18n/dynamic-server.ts` on the server — two
casts in the whole codebase instead of `as never` scattered everywhere. They are
separate modules because `dynamic.ts` is imported by client components, and
pulling `next-intl/server` into it would drag server-only code across the
boundary.

`contentKey` drives **both** `howTo.<key>.*` and `faq.<key>.*`. One key on
purpose: a separate `faqKey` would be free to drift out of step with the how-to
family while still type-checking.

## Deployment

Static export (`output: "export"`). **Cloudflare Pages is recommended** over
GitHub Pages: `public/_headers` can set `COOP`/`COEP` for `SharedArrayBuffer`,
which Tesseract.js and any wasm-threaded converter need in Phase 4. Those headers
are commented out and must be **scoped to the OCR route** — site-wide `COEP`
blocks third-party subresources.

Set `NEXT_PUBLIC_SITE_URL` at build time; canonical, `hreflang`, the sitemap and
every JSON-LD block need an absolute origin. Without it they are emitted against
`https://example.com` — the build succeeds, so this is the one deployment
setting worth checking in the output.

`ToolSearch` fetches `/search/<locale>.json` from the site root. There is no
`basePath`; adding one would require threading it through that fetch.

import { cp, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

/**
 * pdf.js ships its own worker. Rather than fight the bundler over
 * `new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url)` — which
 * doesn't resolve package specifiers — copy the file into public/ and reference
 * it by a stable absolute URL. Version-pinned by whatever npm installed.
 *
 * The worker alone is NOT enough. pdf.js fetches several asset families lazily
 * at render time, and silently degrades when they are missing:
 *
 *   standard_fonts/  The Standard 14 fonts (Helvetica, Times, Courier, Symbol,
 *                    ZapfDingbats). A PDF is allowed to reference these WITHOUT
 *                    embedding them, because every conforming reader is
 *                    required to have them. pdf.js does not — it fetches them
 *                    from `standardFontDataUrl`. With no URL set, every glyph
 *                    in such a document renders as .notdef, i.e. a tofu box,
 *                    while the layout, rules and images come out perfect.
 *                    That is exactly the symptom this fixes.
 *   cmaps/           Predefined Adobe CMaps: CJK and other non-Latin encodings.
 *                    Same failure mode for those documents.
 *   wasm/            JBIG2 / JPEG2000 / colour-management decoders. Needed for
 *                    scanned PDFs; without them those images drop out.
 *   iccs/            Predefined ICC profiles, for colour-managed documents.
 *
 * These are copied, not bundled, for the same reason as the worker: pdf.js
 * builds the URLs itself at runtime from the string we hand it.
 */
const require = createRequire(import.meta.url);
const root = dirname(require.resolve("pdfjs-dist/package.json"));

const targetDir = "public/vendor";
await mkdir(targetDir, { recursive: true });

await cp(
  join(root, "build", "pdf.worker.min.mjs"),
  join(targetDir, "pdf.worker.min.mjs"),
);

/** Directory name in pdfjs-dist -> directory name under public/vendor/pdfjs/. */
const assetDirs = ["standard_fonts", "cmaps", "wasm", "iccs"];

for (const dir of assetDirs) {
  await cp(join(root, dir), join(targetDir, "pdfjs", dir), {
    recursive: true,
    force: true,
  });
}

console.log(
  `copy-pdf-worker: worker + ${assetDirs.join(", ")} -> ${targetDir}/`,
);

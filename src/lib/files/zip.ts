import { zipSync, type Zippable } from "fflate";
import type { OutputFile } from "@/types/processor";

/**
 * ZIP a result set.
 *
 * fflate rather than JSZip: ~8 kB against ~95 kB gzipped, no dependencies, and
 * per-entry compression control, which is the part that matters here.
 */

/**
 * Formats whose bytes are already compressed. Deflating a JPEG or a PDF burns
 * CPU to save a fraction of a percent, and it is exactly the case a browser-only
 * tool hits most often.
 */
const ALREADY_COMPRESSED =
  /^(?:image\/(?:jpeg|png|webp|gif|avif)|application\/(?:pdf|zip|x-7z-compressed|gzip)|audio\/|video\/)/;

/** Above this many deflatable bytes, drop to the fastest level. */
const FAST_LEVEL_THRESHOLD = 32 * 1024 * 1024;

export type CompressionLevel = 0 | 1 | 6;

/**
 * Pick a deflate level.
 *
 * `zipSync` runs on the calling thread, so the only real risk is a long block.
 * Storing pre-compressed data makes the common case a memcpy, and capping large
 * text sets at level 1 bounds the worst case while still shrinking CSV and JSON
 * substantially.
 */
export function compressionLevelFor(
  mime: string,
  deflatableBytes: number,
): CompressionLevel {
  if (ALREADY_COMPRESSED.test(mime)) return 0;
  return deflatableBytes > FAST_LEVEL_THRESHOLD ? 1 : 6;
}

/** Total bytes of the outputs that are worth deflating. */
export function deflatableBytes(outputs: readonly OutputFile[]): number {
  return outputs.reduce(
    (sum, output) =>
      ALREADY_COMPRESSED.test(output.mime) ? sum : sum + output.data.byteLength,
    0,
  );
}

/**
 * Build fflate's input map.
 *
 * Names are assumed unique — `dedupeOutputNames` in `lib/run/batch.ts` runs
 * first, because a duplicate key here silently drops a file from the archive
 * rather than failing.
 */
export function buildZipEntries(outputs: readonly OutputFile[]): Zippable {
  const budget = deflatableBytes(outputs);
  const entries: Zippable = {};

  for (const output of outputs) {
    entries[output.name] = [
      output.data,
      { level: compressionLevelFor(output.mime, budget) },
    ];
  }

  return entries;
}

/**
 * Derive the archive name from the tool slug, e.g. `split-pdf.zip`. Kept pure
 * and separate so the naming is asserted by a test rather than inlined in a
 * component.
 */
export function zipFileName(slug: string): string {
  return `${slug}.zip`;
}

/** Build the archive as another `OutputFile`, so it downloads like any result. */
export function createZipArchive(
  outputs: readonly OutputFile[],
  slug: string,
): OutputFile {
  if (outputs.length === 0) throw new Error("errors.zipEmpty");

  return {
    name: zipFileName(slug),
    mime: "application/zip",
    data: zipSync(buildZipEntries(outputs)),
  };
}

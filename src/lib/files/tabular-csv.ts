import Papa from "papaparse";

/**
 * A capped slice of a table, for confirmation previews.
 *
 * Capped rather than virtualized. A preview answers one question - "do the
 * columns and the first rows look right?" - and 50 rows answer it. Virtualizing
 * would mean parsing the entire output into memory alongside the output itself,
 * which is the opposite of what a browser-only tool can afford, to render rows
 * nobody scrolls to.
 */
export type TableSlice = {
  /** Row 0 is treated as the header by the renderer. */
  rows: string[][];
  /** Rows available in the source, as far as the cap allowed us to count. */
  totalRows: number;
  truncatedRows: boolean;
  truncatedColumns: boolean;
};

export const PREVIEW_ROWS = 50;
export const PREVIEW_COLUMNS = 20;

/** Bytes read before giving up; a preview must never decode a 200 MB output. */
const MAX_PREVIEW_BYTES = 512 * 1024;

function clamp(rows: string[][]): {
  rows: string[][];
  truncatedColumns: boolean;
} {
  let truncatedColumns = false;
  const clamped = rows.map((row) => {
    if (row.length > PREVIEW_COLUMNS) truncatedColumns = true;
    return row.slice(0, PREVIEW_COLUMNS).map((cell) => String(cell ?? ""));
  });
  return { rows: clamped, truncatedColumns };
}

/**
 * Parse the head of a delimited file.
 *
 * `preview` stops Papa after N rows, so a huge CSV costs one chunk rather than a
 * full parse. The byte slice in front of it is a second guard for the case where
 * a single "row" is enormous because the delimiter was guessed wrong.
 */
export function sliceCsv(bytes: Uint8Array): TableSlice {
  const limited = bytes.subarray(0, MAX_PREVIEW_BYTES);
  const text = new TextDecoder().decode(limited);
  const truncatedBytes = bytes.byteLength > MAX_PREVIEW_BYTES;

  const parsed = Papa.parse<string[]>(text, {
    preview: PREVIEW_ROWS + 1,
    skipEmptyLines: "greedy",
  });

  const rows = parsed.data.filter((row) => Array.isArray(row));
  const truncatedRows = rows.length > PREVIEW_ROWS || truncatedBytes;
  const { rows: clamped, truncatedColumns } = clamp(rows.slice(0, PREVIEW_ROWS));

  return {
    rows: clamped,
    totalRows: rows.length,
    truncatedRows,
    truncatedColumns,
  };
}

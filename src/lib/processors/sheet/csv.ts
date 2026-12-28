import Papa from "papaparse";

/**
 * CSV parsing via PapaParse rather than `split(",")`: quoted fields containing
 * commas and newlines are the normal case in exported data, not an edge case.
 */

export type CsvTable = { rows: string[][] };

export function parseCsv(text: string, delimiter?: string): CsvTable {
  const result = Papa.parse<string[]>(text, {
    delimiter: delimiter ?? "", // "" = auto-detect
    skipEmptyLines: "greedy",
  });

  // Field-count mismatches are recoverable and extremely common; a genuinely
  // unparseable delimiter is not.
  const fatal = result.errors.find((error) => error.type === "Delimiter");
  if (fatal) throw new Error(`errors.csvUnreadable:${fatal.message}`);
  if (result.data.length === 0) throw new Error("errors.csvEmpty");

  return { rows: result.data };
}

/** First row as keys. Duplicate/blank headers are made unique and non-empty. */
export function rowsToRecords(rows: string[][]): Record<string, unknown>[] {
  const [header, ...body] = rows;
  if (!header) throw new Error("errors.csvEmpty");

  const seen = new Map<string, number>();
  const keys = header.map((raw, index) => {
    const base = raw.trim() === "" ? `column${index + 1}` : raw.trim();
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  return body.map((row) =>
    Object.fromEntries(keys.map((key, index) => [key, row[index] ?? null])),
  );
}

/** Records -> rows, with the header as the union of all keys in first-seen order. */
export function recordsToRows(records: Record<string, unknown>[]): string[][] {
  const keys = [...new Set(records.flatMap((record) => Object.keys(record)))];
  const stringify = (value: unknown) =>
    value === null || value === undefined
      ? ""
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);

  return [keys, ...records.map((record) => keys.map((k) => stringify(record[k])))];
}

export function unparseCsv(rows: unknown[][], delimiter: string): string {
  return Papa.unparse(rows, { delimiter, newline: "\r\n" });
}

/**
 * Normalise a JSON payload into records. Accepts an array of objects, a single
 * object, or an array of arrays (treated as rows with a header).
 */
export function jsonToRecords(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    if (value.length === 0) throw new Error("errors.jsonEmptyArray");
    if (value.every((item) => Array.isArray(item))) {
      return rowsToRecords(value.map((row) => (row as unknown[]).map(String)));
    }
    if (value.every((item) => item !== null && typeof item === "object")) {
      return value as Record<string, unknown>[];
    }
    // A flat array of scalars still has a sensible tabular reading.
    return value.map((item) => ({ value: item }));
  }
  if (value !== null && typeof value === "object") {
    return [value as Record<string, unknown>];
  }
  throw new Error("errors.jsonNotTabular");
}

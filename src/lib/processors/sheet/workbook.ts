import * as XLSX from "xlsx";

/**
 * Shared SheetJS plumbing.
 *
 * NOTE: `xlsx` is installed from https://cdn.sheetjs.com, NOT the npm registry.
 * The npm copy is frozen at 0.18.5 and carries prototype-pollution / ReDoS
 * advisories. Do not "fix" the dependency by running `npm install xlsx`.
 */

/**
 * `XLSX.read` sniffs formats and falls back to parsing arbitrary text as a
 * one-cell sheet, so a .xlsx full of garbage returns a nonsense workbook
 * instead of throwing. Check the container signature first:
 *   xlsx/xlsm -> ZIP  ("PK\x03\x04")
 *   xls        -> OLE2 (0xD0CF11E0)
 */
function hasWorkbookSignature(bytes: Uint8Array): boolean {
  const zip =
    bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  const ole2 =
    bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  return zip || ole2;
}

export function readWorkbook(bytes: Uint8Array): XLSX.WorkBook {
  if (bytes.length < 4 || !hasWorkbookSignature(bytes)) {
    throw new Error("errors.workbookUnreadable");
  }
  try {
    return XLSX.read(bytes, { type: "array", cellDates: true });
  } catch {
    throw new Error("errors.workbookUnreadable");
  }
}

export function sheetNames(workbook: XLSX.WorkBook): string[] {
  if (workbook.SheetNames.length === 0) throw new Error("errors.workbookEmpty");
  return workbook.SheetNames;
}

export function getSheet(workbook: XLSX.WorkBook, name: string): XLSX.WorkSheet {
  const sheet = workbook.Sheets[name];
  if (!sheet) throw new Error(`errors.sheetNotFound:${name}`);
  return sheet;
}

/** Build a single-sheet .xlsx from rows. */
export function workbookFromRows(
  rows: unknown[][],
  sheetName = "Sheet1",
): Uint8Array {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName.slice(0, 31));
  return new Uint8Array(
    XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer,
  );
}

/** Build a single-sheet .xlsx from records, deriving the header from all keys. */
export function workbookFromRecords(
  records: Record<string, unknown>[],
  sheetName = "Sheet1",
): Uint8Array {
  const workbook = XLSX.utils.book_new();
  // `json_to_sheet` takes its header from the FIRST record only, silently
  // dropping columns that appear later. Pass the union explicitly.
  const header = [...new Set(records.flatMap((record) => Object.keys(record)))];
  const sheet = XLSX.utils.json_to_sheet(records, { header });
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName.slice(0, 31));
  return new Uint8Array(
    XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer,
  );
}

export const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Excel caps sheet names at 31 chars and forbids []:*?/\ */
export function safeSheetName(name: string): string {
  return name.replace(/[[\]:*?/\\]/g, "_").slice(0, 31) || "Sheet1";
}

export { XLSX };

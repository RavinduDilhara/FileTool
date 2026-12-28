import * as XLSX from "xlsx";
import { readWorkbook } from "@/lib/processors/sheet/workbook";
import {
  PREVIEW_COLUMNS,
  PREVIEW_ROWS,
  type TableSlice,
} from "@/lib/files/tabular-csv";

/**
 * Preview the first sheet of a workbook.
 *
 * Deliberately a SEPARATE module from `tabular-csv.ts`. SheetJS is ~400 kB and
 * the CSV path needs only papaparse (~20 kB); one shared module would put
 * SheetJS in the chunk that previews a CSV. The component dynamic-imports
 * whichever of the two the output's MIME type calls for.
 *
 * NOTE: `xlsx` is installed from https://cdn.sheetjs.com, NOT the npm registry.
 * See the note in `lib/processors/sheet/workbook.ts`.
 */
export function sliceWorkbook(bytes: Uint8Array): TableSlice {
  const workbook = readWorkbook(bytes);
  const name = workbook.SheetNames[0];
  if (name === undefined) throw new Error("errors.workbookEmpty");

  const sheet = workbook.Sheets[name];
  if (sheet === undefined) throw new Error("errors.workbookEmpty");

  const range = sheet["!ref"]
    ? XLSX.utils.decode_range(sheet["!ref"])
    : undefined;
  const totalRows = range ? range.e.r - range.s.r + 1 : 0;
  const totalColumns = range ? range.e.c - range.s.c + 1 : 0;

  /*
   * `sheet_to_json` with `header: 1` yields arrays of cell values. Bounding it
   * with an explicit range means a 100k-row workbook costs 50 rows of work,
   * not a full materialisation next to the output buffer it was built from.
   */
  const bounded = range
    ? {
        s: range.s,
        e: {
          r: Math.min(range.e.r, range.s.r + PREVIEW_ROWS - 1),
          c: Math.min(range.e.c, range.s.c + PREVIEW_COLUMNS - 1),
        },
      }
    : undefined;

  const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
    defval: "",
    raw: false,
    ...(bounded ? { range: bounded } : {}),
  });

  return {
    rows: raw.map((row) => row.map((cell) => String(cell ?? ""))),
    totalRows,
    truncatedRows: totalRows > PREVIEW_ROWS,
    truncatedColumns: totalColumns > PREVIEW_COLUMNS,
  };
}

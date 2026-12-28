import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  PREVIEW_COLUMNS,
  PREVIEW_ROWS,
  sliceCsv,
} from "@/lib/files/tabular-csv";
import { sliceWorkbook } from "@/lib/files/tabular-sheet";

const encode = (text: string) => new TextEncoder().encode(text);

function workbookBytes(rows: unknown[][]): Uint8Array {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Sheet1");
  return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }));
}

describe("sliceCsv", () => {
  it("returns the header row first", () => {
    const slice = sliceCsv(encode("id,name\n1,Ada\n2,Grace\n"));
    expect(slice.rows[0]).toEqual(["id", "name"]);
    expect(slice.rows).toHaveLength(3);
    expect(slice.truncatedRows).toBe(false);
    expect(slice.truncatedColumns).toBe(false);
  });

  it("detects semicolon and tab delimiters", () => {
    expect(sliceCsv(encode("a;b\n1;2\n")).rows[0]).toEqual(["a", "b"]);
    expect(sliceCsv(encode("a\tb\n1\t2\n")).rows[0]).toEqual(["a", "b"]);
  });

  it("keeps quoted commas inside one cell", () => {
    const slice = sliceCsv(encode('id,name\n1,"Lovelace, Ada"\n'));
    expect(slice.rows[1]).toEqual(["1", "Lovelace, Ada"]);
  });

  it("caps rows and flags the truncation", () => {
    const rows = ["id"].concat(
      Array.from({ length: PREVIEW_ROWS + 20 }, (_, i) => String(i)),
    );
    const slice = sliceCsv(encode(rows.join("\n")));
    expect(slice.rows).toHaveLength(PREVIEW_ROWS);
    expect(slice.truncatedRows).toBe(true);
  });

  it("caps columns and flags the truncation", () => {
    const wide = Array.from({ length: PREVIEW_COLUMNS + 5 }, (_, i) => `c${i}`);
    const slice = sliceCsv(encode(`${wide.join(",")}\n`));
    expect(slice.rows[0]).toHaveLength(PREVIEW_COLUMNS);
    expect(slice.truncatedColumns).toBe(true);
  });

  it("skips blank lines", () => {
    const slice = sliceCsv(encode("a,b\n\n1,2\n\n\n"));
    expect(slice.rows).toHaveLength(2);
  });

  it("handles an empty output without throwing", () => {
    const slice = sliceCsv(new Uint8Array(0));
    expect(slice.rows).toEqual([]);
    expect(slice.totalRows).toBe(0);
  });

  it("never decodes more than its byte cap", () => {
    // A 4 MB single-row file must not be fully decoded for a preview.
    const huge = encode(`a,b\n${"x".repeat(4 * 1024 * 1024)},y\n`);
    const slice = sliceCsv(huge);
    expect(slice.truncatedRows).toBe(true);
    expect(slice.rows[0]).toEqual(["a", "b"]);
  });
});

describe("sliceWorkbook", () => {
  it("reads the first sheet, header first", () => {
    const slice = sliceWorkbook(
      workbookBytes([
        ["id", "name"],
        [1, "Ada"],
        [2, "Grace"],
      ]),
    );
    expect(slice.rows[0]).toEqual(["id", "name"]);
    expect(slice.rows[2]).toEqual(["2", "Grace"]);
    expect(slice.totalRows).toBe(3);
    expect(slice.truncatedRows).toBe(false);
  });

  it("stringifies every cell, including numbers and booleans", () => {
    const slice = sliceWorkbook(workbookBytes([["n", "b"], [42, true]]));
    expect(slice.rows[1]?.every((cell) => typeof cell === "string")).toBe(true);
  });

  it("caps rows and reports the real total", () => {
    const rows = [["id"], ...Array.from({ length: 200 }, (_, i) => [i])];
    const slice = sliceWorkbook(workbookBytes(rows));
    expect(slice.rows.length).toBeLessThanOrEqual(PREVIEW_ROWS);
    expect(slice.totalRows).toBe(201);
    expect(slice.truncatedRows).toBe(true);
  });

  it("caps columns", () => {
    const wide = Array.from({ length: PREVIEW_COLUMNS + 8 }, (_, i) => `c${i}`);
    const slice = sliceWorkbook(workbookBytes([wide]));
    expect(slice.rows[0]).toHaveLength(PREVIEW_COLUMNS);
    expect(slice.truncatedColumns).toBe(true);
  });

  it("rejects bytes that are not a workbook", () => {
    // Inherits the container-signature check that `readWorkbook` added in
    // Phase 1 after SheetJS was found parsing arbitrary text as one cell.
    expect(() => sliceWorkbook(encode("definitely not a workbook"))).toThrow(
      "errors.workbookUnreadable",
    );
  });
});

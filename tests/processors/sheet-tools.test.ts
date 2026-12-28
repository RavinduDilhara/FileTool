import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import excelToCsv from "@/lib/processors/sheet/excel-to-csv";
import excelToJson from "@/lib/processors/sheet/excel-to-json";
import csvToExcel from "@/lib/processors/sheet/csv-to-excel";
import csvToJson from "@/lib/processors/sheet/csv-to-json";
import jsonToCsv from "@/lib/processors/sheet/json-to-csv";
import jsonToExcel from "@/lib/processors/sheet/json-to-excel";

const ctx = () => ({ onProgress: vi.fn(), signal: new AbortController().signal });
const decode = (data: Uint8Array) => new TextDecoder().decode(data);

function workbookFile(
  sheets: Record<string, unknown[][]>,
  name = "book.xlsx",
): File {
  const workbook = XLSX.utils.book_new();
  for (const [sheetName, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet(rows),
      sheetName,
    );
  }
  const bytes = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  return new File([bytes as BlobPart], name, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

const textFile = (content: string, name: string, type = "text/plain") =>
  new File([content], name, { type });

describe("excelToCsv", () => {
  it("converts the first sheet by default", async () => {
    const file = workbookFile({
      Alpha: [["a", "b"], [1, 2]],
      Beta: [["x"], [9]],
    });

    const result = await excelToCsv.run(
      { files: [file], options: { sheets: "first", delimiter: "comma" } },
      ctx(),
    );

    expect(result.files).toHaveLength(1);
    expect(decode(result.files[0]!.data).trim()).toBe("a,b\n1,2");
    expect(result.files[0]!.name).toBe("book.csv");
  });

  it("emits one file per sheet when asked for all", async () => {
    const file = workbookFile({ Alpha: [["a"]], Beta: [["b"]] });

    const result = await excelToCsv.run(
      { files: [file], options: { sheets: "all", delimiter: "comma" } },
      ctx(),
    );

    expect(result.files.map((f) => f.name)).toEqual([
      "book-Alpha.csv",
      "book-Beta.csv",
    ]);
  });

  it("honours the chosen delimiter", async () => {
    const file = workbookFile({ S: [["a", "b"]] });

    const result = await excelToCsv.run(
      { files: [file], options: { sheets: "first", delimiter: "semicolon" } },
      ctx(),
    );

    expect(decode(result.files[0]!.data).trim()).toBe("a;b");
  });

  it("reports an unreadable workbook", async () => {
    const broken = textFile("definitely not a workbook", "x.xlsx");
    await expect(
      excelToCsv.run(
        { files: [broken], options: { sheets: "first", delimiter: "comma" } },
        ctx(),
      ),
    ).rejects.toThrow("errors.workbookUnreadable");
  });
});

describe("excelToJson", () => {
  it("uses the first row as keys in records mode", async () => {
    const file = workbookFile({ S: [["name", "age"], ["Ada", 36]] });

    const result = await excelToJson.run(
      {
        files: [file],
        options: { sheets: "first", shape: "records", indent: "2" },
      },
      ctx(),
    );

    expect(JSON.parse(decode(result.files[0]!.data))).toEqual([
      { name: "Ada", age: 36 },
    ]);
  });

  it("keeps raw rows in arrays mode", async () => {
    const file = workbookFile({ S: [["name", "age"], ["Ada", 36]] });

    const result = await excelToJson.run(
      {
        files: [file],
        options: { sheets: "first", shape: "arrays", indent: "2" },
      },
      ctx(),
    );

    expect(JSON.parse(decode(result.files[0]!.data))).toEqual([
      ["name", "age"],
      ["Ada", 36],
    ]);
  });

  it("keys the payload by sheet name when converting all sheets", async () => {
    const file = workbookFile({ Alpha: [["a"], [1]], Beta: [["b"], [2]] });

    const result = await excelToJson.run(
      { files: [file], options: { sheets: "all", shape: "arrays", indent: "2" } },
      ctx(),
    );

    expect(Object.keys(JSON.parse(decode(result.files[0]!.data)))).toEqual([
      "Alpha",
      "Beta",
    ]);
  });
});

describe("csvToExcel", () => {
  it("round-trips through a real workbook", async () => {
    const file = textFile("a,b\n1,2\n", "data.csv", "text/csv");

    const result = await csvToExcel.run(
      { files: [file], options: { delimiter: "auto" } },
      ctx(),
    );

    expect(result.files[0]!.name).toBe("data.xlsx");
    const book = XLSX.read(result.files[0]!.data, { type: "array" });
    const sheet = book.Sheets[book.SheetNames[0]!]!;
    expect(XLSX.utils.sheet_to_csv(sheet).trim()).toBe("a,b\n1,2");
  });

  it("keeps quoted fields containing the delimiter intact", async () => {
    const file = textFile('name,note\n"Ada","x, y"\n', "q.csv", "text/csv");

    const result = await csvToExcel.run(
      { files: [file], options: { delimiter: "comma" } },
      ctx(),
    );

    const book = XLSX.read(result.files[0]!.data, { type: "array" });
    const sheet = book.Sheets[book.SheetNames[0]!]!;
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
    expect(rows[1]).toEqual(["Ada", "x, y"]);
  });
});

describe("csvToJson", () => {
  it("builds records from the header row", async () => {
    const file = textFile("name,age\nAda,36\n", "p.csv", "text/csv");

    const result = await csvToJson.run(
      { files: [file], options: { shape: "records", indent: "2", delimiter: "auto" } },
      ctx(),
    );

    expect(JSON.parse(decode(result.files[0]!.data))).toEqual([
      { name: "Ada", age: "36" },
    ]);
  });

  it("makes duplicate and blank headers unique", async () => {
    const file = textFile("a,a,\n1,2,3\n", "d.csv", "text/csv");

    const result = await csvToJson.run(
      { files: [file], options: { shape: "records", indent: "2", delimiter: "comma" } },
      ctx(),
    );

    expect(Object.keys(JSON.parse(decode(result.files[0]!.data))[0])).toEqual([
      "a",
      "a_2",
      "column3",
    ]);
  });

  it("rejects an empty file", async () => {
    await expect(
      csvToJson.run(
        {
          files: [textFile("", "e.csv", "text/csv")],
          options: { shape: "records", indent: "2", delimiter: "comma" },
        },
        ctx(),
      ),
    ).rejects.toThrow("errors.csvEmpty");
  });
});

describe("jsonToCsv", () => {
  it("writes a header from the union of all keys", async () => {
    const file = textFile(
      JSON.stringify([{ a: 1 }, { b: 2 }]),
      "u.json",
      "application/json",
    );

    const result = await jsonToCsv.run(
      { files: [file], options: { delimiter: "comma" } },
      ctx(),
    );

    const lines = decode(result.files[0]!.data).trim().split("\r\n");
    expect(lines[0]).toBe("a,b");
    expect(lines[1]).toBe("1,");
    expect(lines[2]).toBe(",2");
  });

  it("quotes values containing the delimiter", async () => {
    const file = textFile(
      JSON.stringify([{ note: "x, y" }]),
      "q.json",
      "application/json",
    );

    const result = await jsonToCsv.run(
      { files: [file], options: { delimiter: "comma" } },
      ctx(),
    );

    expect(decode(result.files[0]!.data)).toContain('"x, y"');
  });

  it("rejects a scalar payload", async () => {
    const file = textFile("42", "s.json", "application/json");
    await expect(
      jsonToCsv.run({ files: [file], options: { delimiter: "comma" } }, ctx()),
    ).rejects.toThrow("errors.jsonNotTabular");
  });

  it("reports invalid JSON with the parser message", async () => {
    const file = textFile("{nope}", "b.json", "application/json");
    await expect(
      jsonToCsv.run({ files: [file], options: { delimiter: "comma" } }, ctx()),
    ).rejects.toThrow(/^errors\.invalidJson:/);
  });
});

describe("jsonToExcel", () => {
  it("does not drop columns that first appear in a later record", async () => {
    const file = textFile(
      JSON.stringify([{ a: 1 }, { a: 2, b: 3 }]),
      "late.json",
      "application/json",
    );

    const result = await jsonToExcel.run({ files: [file], options: {} }, ctx());

    const book = XLSX.read(result.files[0]!.data, { type: "array" });
    const sheet = book.Sheets[book.SheetNames[0]!]!;
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
    expect(rows[0]).toEqual(["a", "b"]);
  });

  it("wraps a single object into one row", async () => {
    const file = textFile(
      JSON.stringify({ a: 1 }),
      "one.json",
      "application/json",
    );

    const result = await jsonToExcel.run({ files: [file], options: {} }, ctx());
    const book = XLSX.read(result.files[0]!.data, { type: "array" });
    const rows = XLSX.utils.sheet_to_json<string[]>(
      book.Sheets[book.SheetNames[0]!]!,
      { header: 1 },
    );
    expect(rows).toHaveLength(2);
  });
});

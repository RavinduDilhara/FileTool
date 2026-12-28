import { describe, expect, it } from "vitest";
import {
  parsePageRanges,
  parsePageRangeGroups,
  invertPageRanges,
  numberedName,
} from "@/lib/processors/pdf/page-ranges";

describe("parsePageRanges", () => {
  it("converts 1-based input to 0-based indices", () => {
    expect(parsePageRanges("1,3", 5)).toEqual([0, 2]);
  });

  it("expands inclusive ranges", () => {
    expect(parsePageRanges("2-4", 5)).toEqual([1, 2, 3]);
  });

  it("treats an open end as 'to the last page'", () => {
    expect(parsePageRanges("3-", 5)).toEqual([2, 3, 4]);
  });

  it("treats an open start as 'from page 1'", () => {
    expect(parsePageRanges("-3", 5)).toEqual([0, 1, 2]);
  });

  it("selects everything for 'all' and for an empty spec", () => {
    expect(parsePageRanges("all", 3)).toEqual([0, 1, 2]);
    expect(parsePageRanges("", 3)).toEqual([0, 1, 2]);
    expect(parsePageRanges("  ", 3)).toEqual([0, 1, 2]);
  });

  it("de-duplicates and sorts overlapping input", () => {
    expect(parsePageRanges("3,1-3,2", 5)).toEqual([0, 1, 2]);
  });

  it("tolerates whitespace around parts", () => {
    expect(parsePageRanges(" 1 - 2 , 4 ", 5)).toEqual([0, 1, 3]);
  });

  it("rejects pages beyond the document", () => {
    expect(() => parsePageRanges("7", 5)).toThrow("errors.pageOutOfRange:7");
  });

  it("rejects descending ranges", () => {
    expect(() => parsePageRanges("4-2", 5)).toThrow(
      "errors.descendingPageRange:4-2",
    );
  });

  it("rejects page zero", () => {
    expect(() => parsePageRanges("0", 5)).toThrow("errors.invalidPageRange:0");
  });

  it("rejects non-numeric input", () => {
    expect(() => parsePageRanges("abc", 5)).toThrow(
      "errors.invalidPageRange:abc",
    );
  });

  it("rejects a bare dash", () => {
    expect(() => parsePageRanges("-", 5)).toThrow("errors.invalidPageRange:-");
  });
});

describe("parsePageRangeGroups", () => {
  it("keeps comma-separated groups separate, which is what split needs", () => {
    expect(parsePageRangeGroups("1-2,5-6", 6)).toEqual([
      [0, 1],
      [4, 5],
    ]);
  });

  it("preserves the order the user typed, not sorted order", () => {
    expect(parsePageRangeGroups("5,1", 6)).toEqual([[4], [0]]);
  });
});

describe("invertPageRanges", () => {
  it("returns the complement", () => {
    expect(invertPageRanges("2", 4)).toEqual([0, 2, 3]);
  });

  it("returns nothing when everything is selected", () => {
    expect(invertPageRanges("1-3", 3)).toEqual([]);
  });
});

describe("numberedName", () => {
  it("zero-pads to the width of the total", () => {
    expect(numberedName("report.pdf", 0, 10, "pdf")).toBe("report-01.pdf");
    expect(numberedName("report.pdf", 9, 10, "pdf")).toBe("report-10.pdf");
  });

  it("does not pad when there are fewer than ten parts", () => {
    expect(numberedName("a.pdf", 0, 3, "pdf")).toBe("a-1.pdf");
  });

  it("replaces the original extension", () => {
    expect(numberedName("scan.pdf", 0, 1, "jpg")).toBe("scan-1.jpg");
  });
});

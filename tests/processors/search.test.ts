import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import de from "@/messages/de.json";
import { categories } from "@/config/categories";
import { tools } from "@/config/tools";
import { searchTools, withinOneEdit } from "@/lib/search/match";
import {
  buildSearchIndex,
  fold,
  termsForTool,
  tokenize,
} from "@/lib/search/records";

const index = buildSearchIndex({
  locale: "en",
  tools,
  categories,
  messages: en as Record<string, unknown>,
});
const germanIndex = buildSearchIndex({
  locale: "de",
  tools,
  categories,
  messages: de as Record<string, unknown>,
});

/** Top result slug for a query, or undefined. */
function top(query: string, records = index.records): string | undefined {
  return searchTools(records, query)[0]?.record.slug;
}

function slugs(query: string, records = index.records): string[] {
  return searchTools(records, query).map((hit) => hit.record.slug);
}

describe("fold and tokenize", () => {
  it("strips diacritics and lower-cases", () => {
    expect(fold("Zusammenf\u00fchren")).toBe("zusammenfuhren");
    expect(fold("Fran\u00e7ais")).toBe("francais");
    expect(fold("Compresi\u00f3n")).toBe("compresion");
  });

  it("splits on punctuation and discards empties", () => {
    expect(tokenize("PDF-to-JPG, fast!")).toEqual(["pdf", "to", "jpg", "fast"]);
    expect(tokenize("   ")).toEqual([]);
    expect(tokenize(".jpeg")).toEqual(["jpeg"]);
  });
});

describe("index records", () => {
  it("covers every tool", () => {
    expect(index.records).toHaveLength(tools.length);
    expect(new Set(index.records.map((r) => r.slug)).size).toBe(tools.length);
  });

  it("carries extensions as match terms", () => {
    const terms = termsForTool(tools.find((t) => t.slug === "jpg-to-png")!);
    expect(terms).toContain("jpg");
    expect(terms).toContain("jpeg");
    expect(terms).toContain("png");
  });

  it("de-duplicates terms", () => {
    for (const record of index.records) {
      expect(new Set(record.terms).size, record.slug).toBe(record.terms.length);
    }
  });

  it("fails loudly on a missing title rather than indexing an empty string", () => {
    expect(() =>
      buildSearchIndex({
        locale: "xx",
        tools,
        categories,
        messages: { categories: {}, tools: {} },
      }),
    ).toThrow(/missing tools\./);
  });
});

describe("withinOneEdit", () => {
  it("accepts a substitution, insertion or deletion", () => {
    expect(withinOneEdit("merge", "merge")).toBe(true);
    expect(withinOneEdit("merge", "marge")).toBe(true); // substitution
    expect(withinOneEdit("merge", "mrge")).toBe(true); // deletion
    expect(withinOneEdit("merge", "merrge")).toBe(true); // insertion
    expect(withinOneEdit("merge", "merg")).toBe(true); // trailing deletion
  });

  it("rejects two or more edits", () => {
    expect(withinOneEdit("merge", "mrgee")).toBe(false);
    expect(withinOneEdit("merge", "mrg")).toBe(false);
    expect(withinOneEdit("compress", "resize")).toBe(false);
  });
});

describe("searchTools", () => {
  it("returns nothing for an empty or punctuation-only query", () => {
    expect(searchTools(index.records, "")).toEqual([]);
    expect(searchTools(index.records, "   ")).toEqual([]);
    expect(searchTools(index.records, "---")).toEqual([]);
  });

  it("puts an exact slug match first", () => {
    expect(top("merge pdf")).toBe("merge-pdf");
    expect(top("merge-pdf")).toBe("merge-pdf");
    expect(top("pdf to jpg")).toBe("pdf-to-jpg");
    expect(top("csv to json")).toBe("csv-to-json");
  });

  it("requires every query token to match (AND, not OR)", () => {
    // "excel csv" must not return every tool that merely mentions Excel.
    for (const slug of slugs("excel csv")) {
      expect(slug).toMatch(/excel|csv/);
    }
    expect(slugs("excel csv")).toContain("excel-to-csv");
    expect(slugs("pdf zzzzz")).toEqual([]);
  });

  it("matches on file extension, including aliases from the registry", () => {
    expect(slugs("jpeg")).toContain("jpg-to-png");
    expect(slugs("xlsx")).toContain("excel-to-csv");
    expect(slugs("minify")).toContain("json-formatter");
  });

  it("ranks a title match above a description-only match", () => {
    const results = searchTools(index.records, "rotate");
    expect(results[0]?.record.slug).toBe("rotate-pdf");
  });

  it("tolerates a single typo in a long token", () => {
    expect(top("comressor")).toBe("image-compressor");
    expect(top("extrat pdf pages")).toBe("extract-pdf-pages");
  });

  it("does not fuzzy-match short tokens", () => {
    // "pdq" is one edit from "pdf" but far too short to be a safe guess.
    expect(searchTools(index.records, "pdq")).toEqual([]);
  });

  it("respects the result limit", () => {
    expect(searchTools(index.records, "pdf", 3)).toHaveLength(3);
    expect(searchTools(index.records, "pdf", 100).length).toBeGreaterThan(3);
  });

  it("is deterministic", () => {
    expect(slugs("image")).toEqual(slugs("image"));
  });

  it("searches the German catalogue, with or without umlauts", () => {
    expect(top("zusammenf\u00fchren", germanIndex.records)).toBe("merge-pdf");
    expect(top("zusammenfuhren", germanIndex.records)).toBe("merge-pdf");
  });

  it("still matches locale-independent terms in a translated index", () => {
    // The whole reason extensions live in the registry rather than in four
    // catalogues: "xlsx" has to work in German too.
    expect(slugs("xlsx", germanIndex.records)).toContain("excel-to-csv");
    expect(top("pdf-to-jpg", germanIndex.records)).toBe("pdf-to-jpg");
  });
});

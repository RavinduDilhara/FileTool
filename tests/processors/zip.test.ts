import { describe, expect, it } from "vitest";
import { unzipSync } from "fflate";
import {
  buildZipEntries,
  compressionLevelFor,
  createZipArchive,
  deflatableBytes,
  zipFileName,
} from "@/lib/files/zip";
import { sliceCsv } from "@/lib/files/tabular-csv";
import type { OutputFile } from "@/types/processor";

function output(name: string, mime: string, body: string | Uint8Array): OutputFile {
  return {
    name,
    mime,
    data: typeof body === "string" ? new TextEncoder().encode(body) : body,
  };
}

describe("compression level", () => {
  it("stores already-compressed formats instead of deflating them", () => {
    for (const mime of [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
      "application/zip",
      "video/mp4",
    ]) {
      expect(compressionLevelFor(mime, 1000), mime).toBe(0);
    }
  });

  it("deflates text formats", () => {
    expect(compressionLevelFor("text/csv", 1000)).toBe(6);
    expect(compressionLevelFor("application/json", 1000)).toBe(6);
  });

  it("drops to the fastest level once there is a lot of text to deflate", () => {
    // Bounds how long zipSync can block the main thread.
    expect(compressionLevelFor("text/csv", 64 * 1024 * 1024)).toBe(1);
  });

  it("counts only the deflatable bytes towards that budget", () => {
    const outputs = [
      output("a.csv", "text/csv", "x".repeat(100)),
      output("b.jpg", "image/jpeg", new Uint8Array(10_000)),
    ];
    expect(deflatableBytes(outputs)).toBe(100);
  });
});

describe("zip entries", () => {
  it("keys entries by output name and applies the chosen level", () => {
    const entries = buildZipEntries([
      output("a.csv", "text/csv", "id,name\n1,x\n"),
      output("b.png", "image/png", new Uint8Array(16)),
    ]);

    expect(Object.keys(entries).sort()).toEqual(["a.csv", "b.png"]);
    expect((entries["a.csv"] as [Uint8Array, { level: number }])[1].level).toBe(6);
    expect((entries["b.png"] as [Uint8Array, { level: number }])[1].level).toBe(0);
  });

  it("names the archive after the tool slug", () => {
    expect(zipFileName("split-pdf")).toBe("split-pdf.zip");
  });
});

describe("createZipArchive", () => {
  it("round-trips every output byte-for-byte", () => {
    const outputs = [
      output("one.csv", "text/csv", "id,name\n1,Ada\n2,Grace\n"),
      output("two.json", "application/json", '{"ok":true}'),
      output("three.png", "image/png", new Uint8Array([1, 2, 3, 4, 5])),
    ];

    const archive = createZipArchive(outputs, "demo");
    expect(archive.name).toBe("demo.zip");
    expect(archive.mime).toBe("application/zip");

    const unpacked = unzipSync(archive.data);
    expect(Object.keys(unpacked).sort()).toEqual([
      "one.csv",
      "three.png",
      "two.json",
    ]);
    for (const original of outputs) {
      expect(Array.from(unpacked[original.name]!), original.name).toEqual(
        Array.from(original.data),
      );
    }
  });

  it("keeps a stored entry recoverable too", () => {
    // Level 0 is the path most outputs take, so assert it specifically.
    const bytes = new Uint8Array(256).map((_, index) => index);
    const archive = createZipArchive([output("p.jpg", "image/jpeg", bytes)], "t");
    expect(Array.from(unzipSync(archive.data)["p.jpg"]!)).toEqual(Array.from(bytes));
  });

  it("actually compresses repetitive text", () => {
    const text = "id,value\n".repeat(2000);
    const archive = createZipArchive([output("a.csv", "text/csv", text)], "t");
    expect(archive.data.byteLength).toBeLessThan(text.length / 4);
  });

  it("produces a CSV that still parses after a round trip", () => {
    // End to end: convert -> zip -> unzip -> preview.
    const csv = "id,name\n1,Ada\n2,Grace\n";
    const archive = createZipArchive([output("a.csv", "text/csv", csv)], "t");
    const slice = sliceCsv(unzipSync(archive.data)["a.csv"]!);
    expect(slice.rows[0]).toEqual(["id", "name"]);
    expect(slice.rows[2]).toEqual(["2", "Grace"]);
  });

  it("refuses to build an empty archive", () => {
    expect(() => createZipArchive([], "t")).toThrow("errors.zipEmpty");
  });
});

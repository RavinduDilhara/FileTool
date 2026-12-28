import { describe, expect, it, vi } from "vitest";
import jsonFormat from "@/lib/processors/text/json-format";

function makeFile(name: string, content: string): File {
  return new File([content], name, { type: "application/json" });
}

const ctx = () => ({
  onProgress: vi.fn(),
  signal: new AbortController().signal,
});

function decode(data: Uint8Array): string {
  return new TextDecoder().decode(data);
}

describe("jsonFormat", () => {
  it("formats with the requested indentation", async () => {
    const result = await jsonFormat.run(
      {
        files: [makeFile("a.json", '{"b":1,"a":2}')],
        options: { indent: "2", sortKeys: false },
      },
      ctx(),
    );

    expect(decode(result.files[0]!.data)).toBe('{\n  "b": 1,\n  "a": 2\n}\n');
  });

  it("sorts keys recursively when asked", async () => {
    const result = await jsonFormat.run(
      {
        files: [makeFile("a.json", '{"b":{"d":1,"c":2},"a":3}')],
        options: { indent: "2", sortKeys: true },
      },
      ctx(),
    );

    const parsed = JSON.parse(decode(result.files[0]!.data));
    expect(Object.keys(parsed)).toEqual(["a", "b"]);
    expect(Object.keys(parsed.b)).toEqual(["c", "d"]);
  });

  it("supports tab indentation", async () => {
    const result = await jsonFormat.run(
      {
        files: [makeFile("a.json", '{"a":1}')],
        options: { indent: "tab", sortKeys: false },
      },
      ctx(),
    );

    expect(decode(result.files[0]!.data)).toContain('\t"a": 1');
  });

  it("throws a translation key for invalid JSON", async () => {
    await expect(
      jsonFormat.run(
        {
          files: [makeFile("a.json", "{nope}")],
          options: { indent: "2", sortKeys: false },
        },
        ctx(),
      ),
    ).rejects.toThrow(/^errors\.invalidJson:/);
  });

  it("names the output after the input", async () => {
    const result = await jsonFormat.run(
      {
        files: [makeFile("data.json", "[]")],
        options: { indent: "2", sortKeys: false },
      },
      ctx(),
    );

    expect(result.files[0]!.name).toBe("data.formatted.json");
  });

  it("reports progress and finishes at 1", async () => {
    const context = ctx();
    await jsonFormat.run(
      {
        files: [makeFile("a.json", "{}")],
        options: { indent: "2", sortKeys: false },
      },
      context,
    );

    const fractions = context.onProgress.mock.calls.map((c) => c[0].fraction);
    expect(fractions.at(-1)).toBe(1);
  });
});

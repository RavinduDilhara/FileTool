import { describe, expect, it, vi } from "vitest";
import {
  base64Decode,
  base64Encode,
  base64ToBytes,
  bytesToBase64,
  wrapLines,
} from "@/lib/processors/text/base64";

const ctx = () => ({ onProgress: vi.fn(), signal: new AbortController().signal });
const decode = (data: Uint8Array) => new TextDecoder().decode(data);

describe("bytesToBase64", () => {
  it("matches the RFC 4648 test vectors", () => {
    const vectors: [string, string][] = [
      ["", ""],
      ["f", "Zg=="],
      ["fo", "Zm8="],
      ["foo", "Zm9v"],
      ["foob", "Zm9vYg=="],
      ["fooba", "Zm9vYmE="],
      ["foobar", "Zm9vYmFy"],
    ];

    for (const [input, expected] of vectors) {
      expect(bytesToBase64(new TextEncoder().encode(input))).toBe(expected);
    }
  });

  it("round-trips bytes above 0x7F, where btoa/atob corrupt data", () => {
    const bytes = new Uint8Array([0x00, 0x80, 0xff, 0xfe, 0x7f]);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });

  it("round-trips every byte value", () => {
    const bytes = new Uint8Array(256);
    for (let i = 0; i < 256; i += 1) bytes[i] = i;
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });

  it("uses the URL-safe alphabet when asked", () => {
    const bytes = new Uint8Array([0xfb, 0xff]);
    expect(bytesToBase64(bytes)).toBe("+/8=");
    expect(bytesToBase64(bytes, true)).toBe("-_8=");
  });
});

describe("base64ToBytes", () => {
  it("accepts the URL-safe alphabet", () => {
    expect(base64ToBytes("-_8=")).toEqual(new Uint8Array([0xfb, 0xff]));
  });

  it("ignores whitespace and newlines", () => {
    expect(decode(base64ToBytes("Zm9v\nYmFy"))).toBe("foobar");
    expect(decode(base64ToBytes("Zm9v YmFy"))).toBe("foobar");
  });

  it("tolerates missing padding", () => {
    expect(decode(base64ToBytes("Zm8"))).toBe("fo");
  });

  it("rejects characters outside the alphabet", () => {
    expect(() => base64ToBytes("Zm9v!!")).toThrow("errors.invalidBase64");
  });

  it("rejects a length that cannot encode whole bytes", () => {
    expect(() => base64ToBytes("Z")).toThrow("errors.invalidBase64");
  });
});

describe("wrapLines", () => {
  it("wraps at the requested width", () => {
    expect(wrapLines("abcdef", 2)).toBe("ab\ncd\nef");
  });

  it("returns the input unchanged for width 0", () => {
    expect(wrapLines("abcdef", 0)).toBe("abcdef");
  });
});

describe("base64Encode processor", () => {
  it("appends .base64.txt to the original name", async () => {
    const file = new File(["foobar"], "notes.bin", {
      type: "application/octet-stream",
    });

    const result = await base64Encode.run(
      { files: [file], options: { urlSafe: false, wrap: 0 } },
      ctx(),
    );

    expect(result.files[0]!.name).toBe("notes.bin.base64.txt");
    expect(decode(result.files[0]!.data).trim()).toBe("Zm9vYmFy");
  });
});

describe("base64Decode processor", () => {
  it("decodes back to the original bytes", async () => {
    const file = new File(["Zm9vYmFy"], "payload.base64.txt", {
      type: "text/plain",
    });

    const result = await base64Decode.run(
      { files: [file], options: { outputName: "" } },
      ctx(),
    );

    expect(decode(result.files[0]!.data)).toBe("foobar");
    expect(result.files[0]!.name).toBe("payload");
  });

  it("strips a data: URL prefix", async () => {
    const file = new File(["data:image/png;base64,Zm9vYmFy"], "d.txt", {
      type: "text/plain",
    });

    const result = await base64Decode.run(
      { files: [file], options: { outputName: "out.bin" } },
      ctx(),
    );

    expect(decode(result.files[0]!.data)).toBe("foobar");
    expect(result.files[0]!.name).toBe("out.bin");
  });

  it("surfaces invalid input as a translation key", async () => {
    const file = new File(["not base64 !!"], "x.txt", { type: "text/plain" });
    await expect(
      base64Decode.run({ files: [file], options: { outputName: "" } }, ctx()),
    ).rejects.toThrow("errors.invalidBase64");
  });
});

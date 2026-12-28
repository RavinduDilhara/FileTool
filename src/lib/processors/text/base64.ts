import { defineProcessor, type Processor } from "@/types/processor";

/**
 * Base64 encode/decode.
 *
 * `btoa`/`atob` are deliberately avoided: they operate on latin-1 code units
 * and corrupt any byte above 0x7F. These work on raw bytes, so binary files
 * round-trip exactly.
 */

const ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function bytesToBase64(bytes: Uint8Array, urlSafe = false): string {
  const alphabet = urlSafe ? URL_ALPHABET : ALPHABET;
  let output = "";

  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];

    output += alphabet[a >> 2];
    output += alphabet[((a & 0x03) << 4) | ((b ?? 0) >> 4)];
    output += b === undefined ? "=" : alphabet[((b & 0x0f) << 2) | ((c ?? 0) >> 6)];
    output += c === undefined ? "=" : alphabet[c & 0x3f];
  }

  return output;
}

export function base64ToBytes(input: string): Uint8Array {
  // Accept both alphabets, ignore whitespace and optional padding.
  const normalised = input.replace(/[\s\r\n]+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  const stripped = normalised.replace(/=+$/, "");
  if (!/^[A-Za-z0-9+/]*$/.test(stripped)) {
    throw new Error("errors.invalidBase64");
  }
  if (stripped.length % 4 === 1) throw new Error("errors.invalidBase64");

  const bytes = new Uint8Array(Math.floor((stripped.length * 3) / 4));
  let byteIndex = 0;
  let buffer = 0;
  let bits = 0;

  for (const char of stripped) {
    buffer = (buffer << 6) | ALPHABET.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[byteIndex++] = (buffer >> bits) & 0xff;
    }
  }

  return bytes.subarray(0, byteIndex);
}

/** Insert line breaks; some consumers (MIME, PEM) require wrapped output. */
export function wrapLines(text: string, width: number): string {
  if (width <= 0) return text;
  const lines: string[] = [];
  for (let i = 0; i < text.length; i += width) lines.push(text.slice(i, i + width));
  return lines.join("\n");
}

type EncodeOptions = { urlSafe: boolean; wrap: number };

export const base64Encode: Processor<EncodeOptions> = defineProcessor<EncodeOptions>({
  id: "base64Encode",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 40 * 1024 * 1024 },

  async run({ files, options }, { onProgress }) {
    const file = files[0];
    if (!file) throw new Error("errors.noFileSelected");

    onProgress({ fraction: 0.3, stepKey: "progress.readingFile" });
    const bytes = new Uint8Array(await file.arrayBuffer());

    onProgress({ fraction: 0.7, stepKey: "progress.encoding" });
    const encoded = wrapLines(bytesToBase64(bytes, options.urlSafe), options.wrap);
    onProgress({ fraction: 1 });

    return {
      files: [
        {
          name: `${file.name}.base64.txt`,
          mime: "text/plain",
          data: new TextEncoder().encode(encoded + "\n"),
        },
      ],
    };
  },
});

type DecodeOptions = { outputName: string };

export const base64Decode: Processor<DecodeOptions> = defineProcessor<DecodeOptions>({
  id: "base64Decode",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 60 * 1024 * 1024 },

  async run({ files, options }, { onProgress }) {
    const file = files[0];
    if (!file) throw new Error("errors.noFileSelected");

    onProgress({ fraction: 0.3, stepKey: "progress.readingFile" });
    const text = await file.text();

    onProgress({ fraction: 0.7, stepKey: "progress.decoding" });
    // Tolerate a data: URL prefix — it's what people paste most often.
    const payload = text.replace(/^data:[^;,]*;base64,/, "");
    const data = base64ToBytes(payload);
    onProgress({ fraction: 1 });

    const name =
      options.outputName.trim() ||
      file.name.replace(/\.(base64\.)?txt$/i, "") ||
      "decoded.bin";

    return {
      files: [{ name, mime: "application/octet-stream", data }],
    };
  },
});

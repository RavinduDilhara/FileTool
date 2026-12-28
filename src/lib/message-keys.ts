/**
 * Processors are UI-agnostic, so they signal problems as translation keys with
 * an optional detail suffix: `errors.invalidJson:Unexpected token }`.
 * This is the single place that convention is parsed.
 */
export type ParsedMessage = {
  key: string;
  values: { detail: string };
};

export function parseMessageKey(
  raw: string,
  fallbackKey: string,
  prefix: string,
): ParsedMessage {
  const separator = raw.indexOf(":");
  const key = separator === -1 ? raw : raw.slice(0, separator);
  const detail = separator === -1 ? "" : raw.slice(separator + 1);

  return key.startsWith(prefix)
    ? { key, values: { detail } }
    : { key: fallbackKey, values: { detail: raw } };
}

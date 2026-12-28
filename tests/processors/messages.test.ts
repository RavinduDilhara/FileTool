import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import de from "@/messages/de.json";
import fr from "@/messages/fr.json";
import es from "@/messages/es.json";

type Node = Record<string, unknown>;

function flatten(node: Node, prefix = ""): string[] {
  return Object.entries(node).flatMap(([key, value]) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? flatten(value as Node, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );
}

/**
 * ICU placeholders a message uses, e.g. {current}.
 *
 * Matches `{name` rather than `{name}` so that plural and select arguments
 * (`{count, plural, one {# tool} other {# tools}}`) are captured too. The inner
 * `{# tool}` branches start with `#`, which is not a word character, so they
 * are not mistaken for a second placeholder.
 */
function placeholders(node: Node, prefix = ""): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  for (const [key, value] of Object.entries(node)) {
    const path = `${prefix}${key}`;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      for (const [k, v] of placeholders(value as Node, `${path}.`)) found.set(k, v);
    } else if (typeof value === "string") {
      const names = [...value.matchAll(/\{\s*(\w+)/g)].map((m) => m[1]!);
      if (names.length) found.set(path, new Set(names));
    }
  }
  return found;
}

const locales = { de, fr, es } as Record<string, Node>;
const englishKeys = flatten(en as Node);
const englishPlaceholders = placeholders(en as Node);

describe("message catalogues", () => {
  it.each(Object.keys(locales))("%s has no missing keys", (locale) => {
    const keys = new Set(flatten(locales[locale]!));
    const missing = englishKeys.filter((key) => !keys.has(key));
    expect(missing, `missing in ${locale}`).toEqual([]);
  });

  it.each(Object.keys(locales))("%s has no stray keys", (locale) => {
    const base = new Set(englishKeys);
    const extra = flatten(locales[locale]!).filter((key) => !base.has(key));
    expect(extra, `not in en.json`).toEqual([]);
  });

  it.each(Object.keys(locales))(
    "%s uses the same ICU placeholders as English",
    (locale) => {
      // A translator dropping {total} silently renders an incomplete sentence;
      // inventing {name} throws at render time.
      const theirs = placeholders(locales[locale]!);
      const mismatches: string[] = [];

      for (const [key, expected] of englishPlaceholders) {
        const actual = theirs.get(key) ?? new Set<string>();
        const same =
          actual.size === expected.size &&
          [...expected].every((name) => actual.has(name));
        if (!same) {
          mismatches.push(
            `${key}: expected {${[...expected].join(", ")}}, got {${[...actual].join(", ")}}`,
          );
        }
      }

      expect(mismatches).toEqual([]);
    },
  );

  it("has no empty strings in any locale", () => {
    for (const [locale, messages] of Object.entries({ en, ...locales })) {
      const walk = (node: Node, prefix = ""): void => {
        for (const [key, value] of Object.entries(node)) {
          if (value !== null && typeof value === "object") {
            walk(value as Node, `${prefix}${key}.`);
          } else {
            expect(String(value).trim(), `${locale}: ${prefix}${key}`).not.toBe("");
          }
        }
      };
      walk(messages as Node);
    }
  });

  it("does not leave non-English catalogues as English copies", () => {
    // Guards against the "seed it with en.json and forget" failure mode.
    for (const [locale, messages] of Object.entries(locales)) {
      expect(
        (messages.common as Node).convert,
        `${locale} still has the English "convert"`,
      ).not.toBe((en.common as Node).convert);
    }
  });
});

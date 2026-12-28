import { describe, expect, it } from "vitest";
import {
  LOCALE_STORAGE_KEY,
  pickLocale,
  redirectScript,
} from "@/i18n/negotiate";
import { defaultLocale, locales } from "@/i18n/routing";

/** Run the generated script against a fake window; return where it redirected. */
function runScript(options: {
  languages?: string[];
  stored?: string | null;
  pathname?: string;
  storageThrows?: boolean;
}): string | null {
  let replacedWith: string | null = null;

  const fakeWindow = {
    location: {
      pathname: options.pathname ?? "/",
      replace: (url: string) => {
        replacedWith = url;
      },
    },
    localStorage: {
      getItem: (key: string) => {
        if (options.storageThrows) throw new Error("denied");
        return key === LOCALE_STORAGE_KEY ? (options.stored ?? null) : null;
      },
    },
    navigator: { languages: options.languages ?? [] },
  };

  const script = redirectScript(locales, defaultLocale);
  new Function("window", script)(fakeWindow);
  return replacedWith;
}

describe("pickLocale", () => {
  it("matches an exact tag", () => {
    expect(pickLocale(["de"], locales, "en")).toBe("de");
  });

  it("falls back to the base language of a regional tag", () => {
    expect(pickLocale(["de-AT"], locales, "en")).toBe("de");
    expect(pickLocale(["fr-CA"], locales, "en")).toBe("fr");
    expect(pickLocale(["es-419"], locales, "en")).toBe("es");
  });

  it("is case-insensitive", () => {
    expect(pickLocale(["DE-de"], locales, "en")).toBe("de");
    expect(pickLocale(["FR"], locales, "en")).toBe("fr");
  });

  it("honours the browser's preference order", () => {
    expect(pickLocale(["es", "de", "en"], locales, "en")).toBe("es");
    expect(pickLocale(["de", "es"], locales, "en")).toBe("de");
  });

  it("skips an unsupported tag rather than giving up on it", () => {
    // pt-BR matches nothing; the NEXT preference should win, not the fallback.
    expect(pickLocale(["pt-BR", "fr"], locales, "en")).toBe("fr");
    expect(pickLocale(["zh-CN", "ja", "es-MX"], locales, "en")).toBe("es");
  });

  it("falls back when nothing matches", () => {
    expect(pickLocale(["zh-CN", "ja"], locales, "en")).toBe("en");
    expect(pickLocale([], locales, "en")).toBe("en");
  });

  it("ignores blank and whitespace-only tags", () => {
    expect(pickLocale(["", "   ", "de"], locales, "en")).toBe("de");
  });
});

describe("the inlined redirect script", () => {
  it("redirects to the negotiated locale", () => {
    expect(runScript({ languages: ["de-DE", "en-US"] })).toBe("/de/");
    expect(runScript({ languages: ["fr"] })).toBe("/fr/");
    expect(runScript({ languages: ["zh-CN"] })).toBe("/en/");
  });

  it("prefers an explicit stored choice over the browser's languages", () => {
    // Someone who picked English on a German machine meant it.
    expect(runScript({ languages: ["de-DE"], stored: "en" })).toBe("/en/");
    expect(runScript({ languages: ["en-US"], stored: "es" })).toBe("/es/");
  });

  it("ignores a stored value that is not a supported locale", () => {
    expect(runScript({ languages: ["fr-FR"], stored: "klingon" })).toBe("/fr/");
  });

  it("survives localStorage throwing, as it does in Safari private mode", () => {
    expect(runScript({ languages: ["es-ES"], storageThrows: true })).toBe("/es/");
  });

  it("does NOT redirect away from a genuine dead URL", () => {
    // The same page serves real 404s; bouncing them hides the 404 from the
    // visitor and from a crawler.
    expect(runScript({ languages: ["de"], pathname: "/typo" })).toBeNull();
    expect(runScript({ languages: ["de"], pathname: "/en/tools/nope" })).toBeNull();
  });

  it("handles a browser exposing only navigator.language", () => {
    let replaced: string | null = null;
    const fakeWindow = {
      location: { pathname: "/", replace: (url: string) => (replaced = url) },
      localStorage: { getItem: () => null },
      navigator: { language: "fr-BE" },
    };
    new Function("window", redirectScript(locales, defaultLocale))(fakeWindow);
    expect(replaced).toBe("/fr/");
  });

  it("agrees with pickLocale across every case", () => {
    // The guard against drift: the script is a hand-written copy of the same
    // decision, inlined so it can run before any bundle loads.
    const cases = [
      ["de-DE", "en"],
      ["fr-CA"],
      ["es"],
      ["pt-BR", "fr-FR"],
      ["zh-CN", "ja-JP"],
      ["EN-GB"],
      [],
      ["", "de"],
    ];

    for (const languages of cases) {
      expect(runScript({ languages }), languages.join(",")).toBe(
        `/${pickLocale(languages, locales, defaultLocale)}/`,
      );
    }
  });
});

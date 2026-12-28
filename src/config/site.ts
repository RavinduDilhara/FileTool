export const site = {
  name: "FileTools",
  /** Absolute origin is required at build time for canonical + hreflang tags. */
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://example.com",
} as const;

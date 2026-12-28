import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    /*
     * The registry tests dynamically import all 19 processors, which pulls in
     * pdf-lib, SheetJS and pdf.js. On a cold Vite cache that exceeds the 5s
     * default and fails as a timeout rather than as a real defect.
     */
    testTimeout: 20000,
    server: {
      // next-intl must go through Vite's transform (rather than Node's native
      // ESM loader) for the `next/navigation` alias below to apply.
      deps: { inline: ["next-intl"] },
    },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      /*
       * next-intl's ESM build imports the extensionless "next/navigation",
       * which Node's ESM resolver will not pick up from Next's exports map
       * under Vitest. Mapping it explicitly lets `lib/seo/urls` (which uses
       * next-intl's `getPathname` rather than hand-rolling locale prefixes)
       * be unit-tested in the node environment.
       */
      "next/navigation": fileURLToPath(
        new URL("./node_modules/next/navigation.js", import.meta.url),
      ),
    },
  },
});

import coreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import boundaries from "eslint-plugin-boundaries";

/** Layer type names used by the dependency policy below. */
const to = (...types) => types.map((type) => ({ to: { element: { type } } }));

const config = [
  ...coreWebVitals,
  ...nextTypescript,
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { boundaries },
    settings: {
      "boundaries/elements": [
        { type: "ui", pattern: "src/components/ui/**" },
        { type: "common", pattern: "src/components/common/**" },
        { type: "tools", pattern: "src/components/tools/**" },
        { type: "app", pattern: "src/app/**" },
        { type: "lib", pattern: "src/lib/**" },
        { type: "config", pattern: "src/config/**" },
        { type: "hooks", pattern: "src/hooks/**" },
        { type: "types", pattern: "src/types/**" },
        { type: "i18n", pattern: "src/i18n/**" },
        { type: "store", pattern: "src/store/**" },
      ],
    },
    rules: {
      /**
       * The component layering is ENFORCED, not merely documented:
       *   ui     -> types + lib/utils only. No app knowledge whatsoever.
       *   common -> ui. Composed, still tool-agnostic.
       *   tools  -> common, ui, hooks, config, lib, i18n, store.
       *   app    -> anything; pages compose, they don't implement.
       *
       * Without this rule the layers rot within a month and the structure
       * becomes decoration.
       */
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          policies: [
            { from: [{ element: { type: "ui" } }], allow: to("types", "lib") },
            {
              from: [{ element: { type: "common" } }],
              allow: to("ui", "types", "lib", "i18n", "store"),
            },
            {
              from: [{ element: { type: "tools" } }],
              allow: to(
                "ui",
                "common",
                "tools",
                "hooks",
                "config",
                "lib",
                "types",
                "i18n",
                "store",
              ),
            },
            {
              from: [{ element: { type: "app" } }],
              allow: to(
                "ui",
                "common",
                "tools",
                "hooks",
                "config",
                "lib",
                "types",
                "i18n",
                "store",
                "app",
              ),
            },
            {
              from: [{ element: { type: "hooks" } }],
              allow: to("lib", "config", "types", "store"),
            },
            {
              /**
               * `lib -> i18n` is deliberate and narrow: `lib/seo` builds
               * canonical and hreflang URLs, which requires the locale list and
               * `getPathname`. `i18n` imports nothing from `lib`, so the grant
               * stays acyclic.
               */
              from: [{ element: { type: "lib" } }],
              allow: to("lib", "types", "config", "i18n"),
            },
            { from: [{ element: { type: "config" } }], allow: to("types", "lib") },
            { from: [{ element: { type: "store" } }], allow: to("types") },
            { from: [{ element: { type: "i18n" } }], allow: to("i18n", "types") },
            { from: [{ element: { type: "types" } }], allow: to("types", "lib") },
          ],
        },
      ],
    },
  },
  // public/vendor holds third-party bundles copied in at build time.
  {
    ignores: [
      ".next/**",
      "out/**",
      "node_modules/**",
      "public/vendor/**",
    ],
  },
];

export default config;

import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Fully static site: no server, no API routes, no server actions.
  output: "export",
  // Pin the workspace root; otherwise Turbopack walks up to the home directory.
  turbopack: { root: dirname(fileURLToPath(import.meta.url)) },
  trailingSlash: true,
  images: { unoptimized: true },
  // Surface accidental server-only usage early.
  typescript: { ignoreBuildErrors: false },
};

export default withNextIntl(nextConfig);

import type { ReactNode } from "react";

/**
 * Pass-through root layout. `<html>`/`<body>` live in `[locale]/layout.tsx` so
 * the `lang` attribute can vary per locale — required for a11y and hreflang.
 * This file must exist for Next, but must not render markup.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return children;
}

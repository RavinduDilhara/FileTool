/**
 * Category accent colours.
 *
 * Declared here as a string union, and mapped to Tailwind classes in
 * `components/common/accent.ts` — the same arrangement as `IconName`. The
 * registry stores the NAME, never the classes: a config file that contains
 * `bg-rose-50` is a config file that has to be edited when the design changes.
 *
 * Colour is a navigation aid here, not decoration. PDF tools are red, image
 * tools violet, spreadsheets green, so a returning user finds the right block
 * before reading a single label. It is never the ONLY signal: every card also
 * carries its icon and its name.
 */
export type AccentName =
  | "rose"
  | "blue"
  | "emerald"
  | "amber"
  | "violet"
  | "cyan"
  | "slate";

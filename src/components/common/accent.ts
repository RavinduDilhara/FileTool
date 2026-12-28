import type { AccentName } from "@/types/accent";

export type AccentClasses = {
  /** Icon chip: tinted square behind a category or tool icon. */
  chip: string;
  /** Card hover border. */
  border: string;
  /** Saturated gradient, for headers and bars. */
  gradient: string;
  /** Very light gradient, for page banners behind dark text. */
  wash: string;
  /** Text colour that passes AA on white. */
  text: string;
};

/**
 * Accent name to Tailwind classes.
 *
 * Written out in full, never composed as `` `bg-${name}-50` ``: Tailwind
 * generates CSS by scanning source files for literal class strings, so an
 * interpolated name produces a class that does not exist in the stylesheet and
 * silently renders unstyled. This is the same reason the icon map is explicit.
 *
 * Every `text` below is a 600/700 step, which clears 4.5:1 on white, and every
 * `chip` pairs a 50/100 background with a 600/700 foreground. Colour is never
 * the only cue — each card also carries an icon and a label.
 */
export const accents: Record<AccentName, AccentClasses> = {
  rose: {
    chip: "bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-100",
    border: "group-hover:border-rose-200",
    gradient: "from-rose-500 to-red-500",
    wash: "from-rose-50 via-red-50 to-orange-50",
    text: "text-rose-700",
  },
  blue: {
    chip: "bg-blue-50 text-blue-600 ring-1 ring-inset ring-blue-100",
    border: "group-hover:border-blue-200",
    gradient: "from-blue-500 to-indigo-500",
    wash: "from-blue-50 via-indigo-50 to-sky-50",
    text: "text-blue-700",
  },
  emerald: {
    chip: "bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-100",
    border: "group-hover:border-emerald-200",
    gradient: "from-emerald-500 to-teal-500",
    wash: "from-emerald-50 via-teal-50 to-green-50",
    text: "text-emerald-700",
  },
  amber: {
    chip: "bg-amber-50 text-amber-600 ring-1 ring-inset ring-amber-100",
    border: "group-hover:border-amber-200",
    gradient: "from-amber-500 to-orange-500",
    wash: "from-amber-50 via-orange-50 to-yellow-50",
    text: "text-amber-700",
  },
  violet: {
    chip: "bg-violet-50 text-violet-600 ring-1 ring-inset ring-violet-100",
    border: "group-hover:border-violet-200",
    gradient: "from-violet-500 to-fuchsia-500",
    wash: "from-violet-50 via-fuchsia-50 to-purple-50",
    text: "text-violet-700",
  },
  cyan: {
    chip: "bg-cyan-50 text-cyan-600 ring-1 ring-inset ring-cyan-100",
    border: "group-hover:border-cyan-200",
    gradient: "from-cyan-500 to-sky-500",
    wash: "from-cyan-50 via-sky-50 to-blue-50",
    text: "text-cyan-700",
  },
  slate: {
    chip: "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200",
    border: "group-hover:border-slate-300",
    gradient: "from-slate-500 to-slate-700",
    wash: "from-slate-50 via-slate-100 to-slate-50",
    text: "text-slate-700",
  },
};

/** Falls back to the neutral accent for an unknown name. */
export function accentFor(name: AccentName | undefined): AccentClasses {
  return name ? accents[name] : accents.slate;
}

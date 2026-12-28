import { AlertTriangle, CircleAlert, Info } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  error: {
    box: "border-rose-200 bg-rose-50/80 text-rose-900",
    icon: "text-rose-500",
    Glyph: CircleAlert,
  },
  warning: {
    box: "border-amber-200 bg-amber-50/80 text-amber-900",
    icon: "text-amber-500",
    Glyph: AlertTriangle,
  },
  info: {
    box: "border-sky-200 bg-sky-50/80 text-sky-900",
    icon: "text-sky-500",
    Glyph: Info,
  },
} as const;

/**
 * Tone carries an ICON as well as a colour. Colour alone fails for the ~8% of
 * men with a colour-vision deficiency, and fails completely in a screenshot
 * printed in greyscale.
 */
export function Alert({
  tone,
  title,
  children,
}: {
  tone: keyof typeof tones;
  title?: string;
  children: ReactNode;
}) {
  const { box, icon, Glyph } = tones[tone];

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-xl border p-4 text-sm", box)}
    >
      <Glyph className={cn("mt-0.5 size-5 shrink-0", icon)} aria-hidden />
      <div className="min-w-0 flex-1">
        {title ? <p className="mb-1 font-semibold">{title}</p> : null}
        {children}
      </div>
    </div>
  );
}

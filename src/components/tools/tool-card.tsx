import { ArrowRight } from "lucide-react";
import { useDynamicTranslations } from "@/i18n/dynamic";
import { Link } from "@/i18n/navigation";
import { Icon } from "@/components/common/icon";
import { accentFor } from "@/components/common/accent";
import { getCategoryById } from "@/config/categories";
import { cn } from "@/lib/utils";
import type { ToolConfig } from "@/types/tool";

/**
 * Server Component: tool cards on the homepage ship zero JS.
 *
 * The card takes its colour from its CATEGORY, not from itself. Twenty-seven
 * individually-coloured cards would be noise; seven colour families turn the
 * directory into something you can scan — the red block is PDF, the violet
 * block is images — without reading a single label.
 */
export function ToolCard({ tool }: { tool: ToolConfig }) {
  const t = useDynamicTranslations();
  const accent = accentFor(getCategoryById(tool.category)?.accent);

  return (
    <Link
      href={`/tools/${tool.slug}`}
      className={cn(
        "group relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card transition-all duration-200",
        "hover:-translate-y-1 hover:shadow-card-hover",
        accent.border,
      )}
    >
      {/* A thin accent bar that fills in on hover: colour arrives as a
          response to the pointer rather than shouting from every card. */}
      <span
        aria-hidden
        className={cn(
          "absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gradient-to-r transition-transform duration-300 group-hover:scale-x-100",
          accent.gradient,
        )}
      />

      <span
        className={cn(
          "flex size-11 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-110",
          accent.chip,
        )}
      >
        <Icon name={tool.icon} className="size-5.5" />
      </span>

      <h3 className="font-semibold text-slate-900">
        {t(`tools.${tool.translationKey}.title`)}
      </h3>
      <p className="text-sm leading-relaxed text-slate-600">
        {t(`tools.${tool.translationKey}.description`)}
      </p>

      <ArrowRight
        aria-hidden
        className={cn(
          "absolute right-5 top-5 size-4 -translate-x-1 opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100",
          accent.text,
        )}
      />
    </Link>
  );
}

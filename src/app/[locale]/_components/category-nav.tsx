import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { Icon } from "@/components/common/icon";
import { accentFor } from "@/components/common/accent";
import { cn } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { categories } from "@/config/categories";
import { toolsInCategory } from "@/config/tools";

/**
 * Links to the category pages. Server-rendered, and the reason those pages are
 * reachable by a crawler at all: a sitemap entry with no internal link pointing
 * at it is a weak signal, and the homepage is the strongest page we have.
 */
export function CategoryNav() {
  const t = useTranslations();

  return (
    <section className="flex flex-col gap-5">
      <h2 className="text-2xl font-bold tracking-tight text-slate-900">
        {t("home.browseByCategory")}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((category) => {
          const count = toolsInCategory(category.id).length;
          if (count === 0) return null;
          const accent = accentFor(category.accent);

          return (
            <Link
              key={category.id}
              href={`/category/${category.slug}`}
              className={cn(
                "group flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 shadow-card transition-all duration-200",
                "hover:-translate-y-0.5 hover:shadow-card-hover",
                accent.border,
              )}
            >
              <span
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white transition-transform duration-200 group-hover:scale-110",
                  accent.gradient,
                )}
              >
                <Icon name={category.icon} className="size-5" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold text-slate-900">
                  {t(`categories.${category.id}.name` as never)}
                </span>
                <span className="text-xs font-medium text-slate-500">
                  {t("common.toolCount", { count })}
                </span>
              </span>
              <ChevronRight
                aria-hidden
                className={cn(
                  "ml-auto size-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1",
                  accent.text,
                )}
              />
            </Link>
          );
        })}
      </div>
    </section>
  );
}

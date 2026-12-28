import { useTranslations } from "next-intl";
import { ToolCard } from "@/components/tools/tool-card";
import { Icon } from "@/components/common/icon";
import { accentFor } from "@/components/common/accent";
import { cn } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { categories } from "@/config/categories";
import { toolsInCategory } from "@/config/tools";

/**
 * The full directory, grouped by category. Server-rendered, so 27 cards cost
 * no JavaScript.
 *
 * Each group heading links to that category's own page. The homepage lists
 * everything, so without the link the category routes would be reachable only
 * from the nav above and would read as duplicates of a homepage section.
 */
export function AllTools() {
  const t = useTranslations();

  return (
    <section className="flex flex-col gap-12 pt-16">
      <h2 className="text-2xl font-bold tracking-tight text-slate-900">
        {t("home.allTools")}
      </h2>

      {categories.map((category) => {
        const tools = toolsInCategory(category.id);
        if (tools.length === 0) return null;
        const accent = accentFor(category.accent);

        return (
          <div key={category.id} className="flex flex-col gap-4">
            <h3>
              <Link
                href={`/category/${category.slug}`}
                className="group inline-flex items-center gap-2.5 text-lg font-semibold text-slate-800"
              >
                <span
                  className={cn(
                    "flex size-8 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-110",
                    accent.chip,
                  )}
                >
                  <Icon name={category.icon} className="size-4" />
                </span>
                <span className="group-hover:underline">
                  {t(`categories.${category.id}.name` as never)}
                </span>
              </Link>
            </h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {tools.map((tool) => (
                <ToolCard key={tool.slug} tool={tool} />
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}

import { useTranslations } from "next-intl";
import { Flame } from "lucide-react";
import { ToolCard } from "@/components/tools/tool-card";
import { tools } from "@/config/tools";

export function PopularTools() {
  const t = useTranslations("home");
  const featured = tools.filter((tool) => tool.featured);

  return (
    <section className="flex flex-col gap-5">
      <h2 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-900">
        <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-[0_6px_18px_-6px] shadow-orange-500/70">
          <Flame className="size-5" aria-hidden />
        </span>
        {t("popularTools")}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {featured.map((tool) => (
          <ToolCard key={tool.slug} tool={tool} />
        ))}
      </div>
    </section>
  );
}

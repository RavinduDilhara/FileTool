import { ToolCard } from "@/components/tools/tool-card";
import type { ToolConfig } from "@/types/tool";

/**
 * Cross-links at the foot of a tool page. Server-rendered, so internal linking
 * - the part of on-page SEO that actually compounds across a 27-page catalogue
 * - costs no JavaScript.
 */
export function RelatedTools({
  title,
  tools,
}: {
  title: string;
  tools: readonly ToolConfig[];
}) {
  if (tools.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-bold tracking-tight text-slate-900">{title}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {tools.map((tool) => (
          <ToolCard key={tool.slug} tool={tool} />
        ))}
      </div>
    </section>
  );
}

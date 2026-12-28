import type { FaqEntry } from "@/lib/seo/structured-data";

/**
 * Rendered as <dl>, not a stack of <details>: the answers must be present in
 * the HTML and visible to a crawler without interaction, which is the entire
 * point of putting an FAQ on the page.
 */
export function FaqList({
  title,
  entries,
}: {
  title: string;
  entries: readonly FaqEntry[];
}) {
  if (entries.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-bold tracking-tight text-slate-900">{title}</h2>
      <dl className="flex max-w-3xl flex-col gap-3">
        {entries.map((entry) => (
          <div
            key={entry.question}
            className="flex flex-col gap-1.5 rounded-2xl border border-slate-200/70 bg-white/80 p-5 shadow-card"
          >
            <dt className="font-semibold text-slate-900">{entry.question}</dt>
            <dd className="leading-relaxed text-slate-700">{entry.answer}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

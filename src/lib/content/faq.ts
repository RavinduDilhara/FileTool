import type { DynamicTranslator } from "@/i18n/dynamic";
import type { FaqEntry } from "@/lib/seo/structured-data";

/** Hard ceiling on probed pairs. Raising it costs nothing but a few `has` calls. */
const MAX_ENTRIES = 6;

/**
 * Collect `q1/a1, q2/a2, ...` pairs from one or more message namespaces.
 *
 * Numbered keys rather than a JSON array: an array would need `t.raw` (losing
 * ICU formatting) and would make the message-parity test, which flattens the
 * catalogue to dotted key paths, blind to a locale that dropped an entry.
 * Probing with `has` keeps the catalogue the single source of truth for HOW
 * MANY questions a family answers, so a translator can add a fifth question
 * without touching TypeScript.
 *
 * Returning one flat list is what lets the page render the FAQ and emit the
 * matching FAQPage JSON-LD from the same data - structured data that disagrees
 * with the visible page is a manual action, not a missed opportunity.
 */
export function collectFaqEntries(
  t: DynamicTranslator,
  namespaces: readonly string[],
): FaqEntry[] {
  const entries: FaqEntry[] = [];

  for (const namespace of namespaces) {
    for (let index = 1; index <= MAX_ENTRIES; index += 1) {
      const questionKey = `${namespace}.q${index}`;
      const answerKey = `${namespace}.a${index}`;
      // Stop at the first gap rather than skipping it: a missing q3 with a
      // present q4 is an authoring mistake, not a sparse list.
      if (!t.has(questionKey) || !t.has(answerKey)) break;
      entries.push({ question: t(questionKey), answer: t(answerKey) });
    }
  }

  return entries;
}

import { getTranslations } from "next-intl/server";
import type { DynamicTranslator } from "@/i18n/dynamic";

/**
 * Server-side counterpart of `useDynamicTranslations`.
 *
 * Separate module on purpose: `dynamic.ts` is imported by client components
 * (SettingsPanel), and pulling `next-intl/server` into that module would drag
 * server-only code across the client boundary.
 *
 * Used where a key is composed from registry data rather than written out:
 * `howTo.${contentKey}.title`, `faq.${contentKey}.q1`, `categories.${id}.name`.
 */
export async function getDynamicTranslations(
  namespace?: string,
): Promise<DynamicTranslator> {
  const t = await getTranslations(namespace as never);
  return t as unknown as DynamicTranslator;
}

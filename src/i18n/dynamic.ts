import { useTranslations } from "next-intl";

/** Values accepted by a message with ICU placeholders. */
export type MessageValues = Record<string, string | number>;

export type DynamicTranslator = ((
  key: string,
  values?: MessageValues,
) => string) & {
  /** Whether a message exists — used for per-tool overrides of shared labels. */
  has: (key: string) => boolean;
};

/**
 * next-intl types message keys as literals from `messages/en.json`, which is
 * exactly right for hand-written keys. The registry builds keys at runtime
 * (`tools.${translationKey}.title`, `settings.${name}.label`), so those call
 * sites need a string-keyed translator.
 *
 * Centralised here so there is ONE cast in the codebase rather than an
 * `as never` scattered through every component.
 */
export function useDynamicTranslations(namespace?: string): DynamicTranslator {
  const t = useTranslations(namespace as never);
  return t as unknown as DynamicTranslator;
}

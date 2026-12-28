import { getRequestConfig } from "next-intl/server";
import { routing, isLocale, defaultLocale } from "@/i18n/routing";
import { mergeMessages, type Messages } from "@/i18n/merge";
import englishMessages from "../messages/en.json";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = requested && isLocale(requested) ? requested : defaultLocale;

  const localeMessages =
    locale === defaultLocale
      ? englishMessages
      : ((await import(`../messages/${locale}.json`)).default as Messages);

  return {
    locale,
    messages: mergeMessages(
      englishMessages as Messages,
      localeMessages as Messages,
    ),
    // Static export has no request-time timezone; pin it so SSG and the client
    // format dates identically and hydration doesn't mismatch.
    timeZone: "UTC",
    onError(error) {
      if (process.env.NODE_ENV === "development") console.error(error);
    },
  };
});

export { routing };

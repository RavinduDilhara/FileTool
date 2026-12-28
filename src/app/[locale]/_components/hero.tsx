import { useTranslations } from "next-intl";
import { Lock, Sparkles, WifiOff } from "lucide-react";
import { ToolSearch } from "@/components/tools/tool-search";

/**
 * Single-route section, colocated with its page under `_components/`
 * (underscore keeps it out of routing). It graduates to `components/` only
 * when a SECOND route consumes it - not when one is merely anticipated.
 *
 * The search box is the one client island on the homepage. Its five labels are
 * resolved here, on the server, and passed as props: that is what keeps the
 * root layout's `messages={{}}` intact, so no message catalogue is serialized
 * into the homepage payload.
 */
export function Hero({ locale }: { locale: string }) {
  const t = useTranslations("home");

  const badges = [
    { icon: Lock, label: t("badgePrivate"), className: "bg-emerald-50 text-emerald-700 ring-emerald-100" },
    { icon: Sparkles, label: t("badgeFree"), className: "bg-brand-50 text-brand-700 ring-brand-100" },
    { icon: WifiOff, label: t("badgeOffline"), className: "bg-amber-50 text-amber-700 ring-amber-100" },
  ];

  return (
    <section className="flex flex-col items-center gap-6 pb-12 text-center">
      <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.1]">
        {/* The gradient sits on the headline only: one focal point per screen. */}
        <span className="bg-gradient-to-r from-brand-600 via-fuchsia-600 to-pink-500 bg-clip-text text-transparent">
          {t("heroTitle")}
        </span>
      </h1>
      <p className="max-w-2xl text-lg leading-relaxed text-slate-600">{t("heroSubtitle")}</p>

      <ul className="flex flex-wrap justify-center gap-2">
        {badges.map(({ icon: BadgeIcon, label, className }) => (
          <li
            key={label}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset ${className}`}
          >
            <BadgeIcon className="size-3.5" aria-hidden />
            {label}
          </li>
        ))}
      </ul>

      <div className="w-full max-w-xl text-left">
        <ToolSearch
          locale={locale}
          labels={{
            label: t("searchLabel"),
            placeholder: t("searchPlaceholder"),
            empty: t("searchEmpty"),
            error: t("searchError"),
            hint: t("searchHint"),
          }}
        />
      </div>
    </section>
  );
}

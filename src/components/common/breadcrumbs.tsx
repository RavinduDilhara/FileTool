import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";

export type BreadcrumbItem = {
  name: string;
  /** Omitted on the final crumb, which is the current page. */
  href?: string;
};

/**
 * Visible breadcrumb trail. Props-driven and tool-agnostic, so it stays in the
 * `common` layer: it knows nothing about the registry, and the pages that use
 * it build the trail (and the matching BreadcrumbList JSON-LD) from one list.
 */
export function Breadcrumbs({
  items,
  label,
}: {
  items: readonly BreadcrumbItem[];
  label: string;
}) {
  if (items.length < 2) return null;

  return (
    <nav aria-label={label} className="text-sm text-slate-500">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${item.name}-${index}`} className="flex items-center gap-1.5">
              {index > 0 ? (
                <ChevronRight className="size-3.5 text-slate-300" aria-hidden />
              ) : null}
              {item.href && !last ? (
                <Link
                  href={item.href}
                  className="rounded-md px-1.5 py-0.5 font-medium transition-colors hover:bg-brand-50 hover:text-brand-700"
                >
                  {item.name}
                </Link>
              ) : (
                <span
                  aria-current={last ? "page" : undefined}
                  className="px-1.5 py-0.5 font-semibold text-slate-700"
                >
                  {item.name}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

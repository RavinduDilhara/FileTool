"use client";

import { useCallback, useId, useRef, useState } from "react";
import { Icon } from "@/components/common/icon";
import { Link, useRouter } from "@/i18n/navigation";
import { searchTools } from "@/lib/search/match";
import { SEARCH_INDEX_VERSION } from "@/lib/search/records";
import type { SearchIndex, SearchRecord } from "@/types/search";

export type SearchLabels = {
  label: string;
  placeholder: string;
  /** Rendered with `{query}` already substituted by the server. */
  empty: string;
  error: string;
  hint: string;
};

/**
 * Tool search.
 *
 * Labels arrive as props rather than through `NextIntlClientProvider`: five
 * strings as props beat mounting a message provider around the hero just to
 * read five strings, and it keeps the root layout's `messages={{}}` promise
 * intact.
 *
 * The index itself is fetched from `public/search/<locale>.json` on first
 * interaction, so a visitor who never searches downloads nothing.
 */
export function ToolSearch({
  locale,
  labels,
}: {
  locale: string;
  labels: SearchLabels;
}) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [records, setRecords] = useState<readonly SearchRecord[] | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [active, setActive] = useState(0);
  const requested = useRef(false);

  const load = useCallback(async () => {
    if (requested.current) return;
    requested.current = true;
    setStatus("loading");
    try {
      const response = await fetch(`/search/${locale}.json`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const index = (await response.json()) as SearchIndex;
      // A browser holding a cached file from an older deploy must not render
      // half-populated results; discard it instead.
      if (index.version !== SEARCH_INDEX_VERSION) throw new Error("stale index");
      setRecords(index.records);
      setStatus("idle");
    } catch {
      // Allow a retry on the next keystroke rather than failing permanently.
      requested.current = false;
      setStatus("error");
    }
  }, [locale]);

  const trimmed = query.trim();
  const hits = records && trimmed ? searchTools(records, trimmed) : [];
  // `active` is not clamped in an effect: deriving it keeps the highlight
  // correct when the result list shrinks under the cursor.
  const activeIndex = hits.length === 0 ? -1 : Math.min(active, hits.length - 1);
  const expanded = trimmed.length > 0 && hits.length > 0;

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setQuery("");
      setActive(0);
      return;
    }
    if (hits.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((current) => (current + 1) % hits.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => (current - 1 + hits.length) % hits.length);
    } else if (event.key === "Enter") {
      const hit = hits[activeIndex];
      if (hit) {
        event.preventDefault();
        router.push(`/tools/${hit.record.slug}`);
      }
    }
  }

  return (
    <div className="relative w-full max-w-xl">
      <label htmlFor={`${listId}-input`} className="sr-only">
        {labels.label}
      </label>
      <input
        id={`${listId}-input`}
        type="search"
        role="combobox"
        autoComplete="off"
        aria-expanded={expanded}
        aria-controls={`${listId}-list`}
        aria-activedescendant={
          activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined
        }
        placeholder={labels.placeholder}
        value={query}
        onFocus={load}
        onChange={(event) => {
          void load();
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-card outline-none transition-shadow placeholder:text-slate-400 focus:border-brand-300 focus:shadow-card-hover"
      />

      <p className="pt-2 text-sm text-slate-500">{labels.hint}</p>

      {trimmed.length > 0 ? (
        <div
          className="absolute left-0 right-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card-hover"
          /* Results are announced politely so a screen-reader user learns the
             count without the list stealing focus from the input. */
          aria-live="polite"
        >
          {status === "error" ? (
            <p className="px-4 py-3 text-sm text-red-700">{labels.error}</p>
          ) : hits.length === 0 ? (
            <p className="px-4 py-3 text-sm text-slate-600">
              {status === "loading" ? labels.placeholder : labels.empty}
            </p>
          ) : (
            <ul id={`${listId}-list`} role="listbox" aria-label={labels.label}>
              {hits.map((hit, index) => (
                <li key={hit.record.slug} role="presentation">
                  <Link
                    id={`${listId}-option-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    href={`/tools/${hit.record.slug}`}
                    onMouseEnter={() => setActive(index)}
                    className={`flex items-center gap-3 px-4 py-2.5 ${
                      index === activeIndex ? "bg-brand-50" : "bg-white"
                    }`}
                  >
                    <Icon
                      name={hit.record.icon}
                      className="size-5 shrink-0 text-brand-600"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-slate-900">
                        {hit.record.title}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {hit.record.categoryName}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

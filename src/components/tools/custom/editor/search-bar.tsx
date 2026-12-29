"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Search, X } from "lucide-react";
import type { PagePlan } from "@/types/pdf-edit";
import type { PageResolver } from "./resolve-page";

/**
 * Find text in the document.
 *
 * Searches the same text layer the "Edit text" tool reads, over every page in
 * the plan - so a page inserted from another PDF is searched too, and a page
 * the user deleted is not. A scanned page has no text layer and simply
 * contributes no matches; saying "0 results" for a document that visibly
 * contains the word would be worse than saying nothing, which is why the
 * empty state names the reason.
 *
 * Scanning is on demand rather than on open: parsing the text of a 300-page
 * report costs real time, and most visitors never search.
 */

export type SearchHit = {
  /** Index into the page plan, which is what the editor navigates by. */
  planIndex: number;
  text: string;
};

export function SearchBar({
  plan,
  resolve,
  labels,
  onGo,
}: {
  plan: PagePlan;
  resolve: PageResolver;
  labels: {
    search: string;
    placeholder: string;
    searching: string;
    results: (current: number, total: number) => string;
    none: string;
    previous: string;
    next: string;
    close: string;
  };
  onGo: (planIndex: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [at, setAt] = useState(0);

  /* Bumped on every run; a slow scan from an earlier query must not land. */
  const run = useRef(0);

  async function search(term: string) {
    const token = ++run.current;
    const needle = term.trim().toLowerCase();

    if (needle.length === 0) {
      setHits(null);
      return;
    }

    setBusy(true);
    const found: SearchHit[] = [];
    /* One page can be in the plan twice; its text is read once. */
    const seen = new Map<number, string[]>();

    for (const [planIndex, entry] of plan.entries()) {
      let lines = seen.get(entry.source);

      if (!lines) {
        const page = resolve(entry.source);
        lines =
          page?.kind === "render"
            ? (await page.source.textRuns(page.page)).map((line) => line.text)
            : [];
        seen.set(entry.source, lines);
      }

      // Abandoned: the user has typed again since this scan started.
      if (token !== run.current) return;

      for (const line of lines) {
        if (line.toLowerCase().includes(needle)) {
          found.push({ planIndex, text: line.trim() });
        }
      }
    }

    if (token !== run.current) return;
    setHits(found);
    setAt(0);
    setBusy(false);
    if (found[0]) onGo(found[0].planIndex);
  }

  function step(by: number) {
    if (!hits || hits.length === 0) return;
    const next = (at + by + hits.length) % hits.length;
    setAt(next);
    const hit = hits[next];
    if (hit) onGo(hit.planIndex);
  }

  if (!open) {
    return (
      <button
        type="button"
        aria-label={labels.search}
        title={labels.search}
        onClick={() => setOpen(true)}
        className="flex size-9 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-brand-50 hover:text-brand-700"
      >
        <Search className="size-4" aria-hidden />
      </button>
    );
  }

  return (
    <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1 shadow-sm">
      <Search className="size-4 shrink-0 text-slate-400" aria-hidden />
      <input
        type="search"
        autoFocus
        aria-label={labels.search}
        placeholder={labels.placeholder}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            // Enter searches the first time and steps through after that,
            // which is what every other find bar does.
            if (hits === null) void search(query);
            else step(event.shiftKey ? -1 : 1);
          }
          if (event.key === "Escape") setOpen(false);
        }}
        className="w-36 bg-transparent text-sm outline-none sm:w-48"
      />

      {busy ? (
        <Loader2 className="size-4 shrink-0 animate-spin text-brand-600" aria-hidden />
      ) : null}

      {hits !== null && !busy ? (
        <span className="shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums text-slate-500">
          {hits.length === 0 ? labels.none : labels.results(at + 1, hits.length)}
        </span>
      ) : null}

      <button
        type="button"
        aria-label={labels.previous}
        disabled={!hits || hits.length === 0}
        onClick={() => step(-1)}
        className="flex size-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
      >
        <ChevronLeft className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        aria-label={labels.next}
        disabled={!hits || hits.length === 0}
        onClick={() => step(1)}
        className="flex size-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
      >
        <ChevronRight className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        aria-label={labels.close}
        onClick={() => {
          setOpen(false);
          setHits(null);
          run.current += 1;
        }}
        className="flex size-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

import { fold, tokenize } from "@/lib/search/records";
import type { SearchHit, SearchRecord } from "@/types/search";

/**
 * Ranking weights. Tuned so that a token hitting a tool's TITLE always
 * outranks the same token hitting a description: typing "pdf" should surface
 * "Merge PDF" before "CSV to Excel" merely because the latter's description
 * happens to mention PDF.
 */
const WEIGHT = {
  titleExact: 100,
  titlePrefix: 70,
  termExact: 60,
  termPrefix: 40,
  descriptionExact: 24,
  descriptionPrefix: 12,
  /** Below every exact/prefix weight: a typo match is a last resort. */
  fuzzy: 18,
} as const;

/** Whole-query bonuses, applied once rather than per token. */
const BONUS = {
  slugExact: 250,
  titlePrefix: 60,
  featured: 5,
} as const;

/** Shortest token eligible for typo tolerance. */
const MIN_FUZZY_LENGTH = 4;
/** Caps worst-case work on a pasted paragraph. */
const MAX_QUERY_TOKENS = 8;

type PreparedRecord = {
  record: SearchRecord;
  titleTokens: string[];
  descriptionTokens: string[];
  terms: string[];
  foldedTitle: string;
  foldedSlug: string;
};

/**
 * Preparation is pure per-record work that must not be repeated on every
 * keystroke. Cached against the records array itself, so callers keep the
 * simple `searchTools(records, query)` signature.
 */
const prepared = new WeakMap<readonly SearchRecord[], PreparedRecord[]>();

function prepare(records: readonly SearchRecord[]): PreparedRecord[] {
  const cached = prepared.get(records);
  if (cached) return cached;

  const result = records.map((record) => ({
    record,
    titleTokens: tokenize(record.title),
    descriptionTokens: tokenize(record.description),
    terms: record.terms.map(fold),
    foldedTitle: fold(record.title),
    foldedSlug: fold(record.slug),
  }));

  prepared.set(records, result);
  return result;
}

/**
 * True when `a` and `b` are at most one insertion, deletion or substitution
 * apart. A bounded walk rather than a full Levenshtein matrix: this runs
 * records x tokens times per keystroke, so allocating an O(n*m) table here
 * would be the one hot spot in the whole feature.
 */
export function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;

  let i = 0;
  let j = 0;
  let edits = 0;

  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (a.length === b.length) {
      i += 1;
      j += 1;
    } else if (a.length > b.length) {
      i += 1;
    } else {
      j += 1;
    }
  }

  // Whatever is left over in the longer string is one trailing edit.
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function bestTokenScore(token: string, entry: PreparedRecord): number {
  let best = 0;

  for (const candidate of entry.titleTokens) {
    if (candidate === token) return WEIGHT.titleExact;
    if (candidate.startsWith(token)) best = Math.max(best, WEIGHT.titlePrefix);
  }
  for (const candidate of entry.terms) {
    if (candidate === token) best = Math.max(best, WEIGHT.termExact);
    else if (candidate.startsWith(token)) best = Math.max(best, WEIGHT.termPrefix);
  }
  if (best >= WEIGHT.termPrefix) return best;

  for (const candidate of entry.descriptionTokens) {
    if (candidate === token) best = Math.max(best, WEIGHT.descriptionExact);
    else if (candidate.startsWith(token)) {
      best = Math.max(best, WEIGHT.descriptionPrefix);
    }
  }
  if (best > 0) return best;

  // Typo tolerance, deliberately last and only for tokens long enough that a
  // single edit is more likely a typo than a different word ("pdf"/"pdq").
  if (token.length >= MIN_FUZZY_LENGTH) {
    for (const candidate of [...entry.titleTokens, ...entry.terms]) {
      if (withinOneEdit(candidate, token)) return WEIGHT.fuzzy;
    }
  }

  return 0;
}

/**
 * Rank tools against a free-text query.
 *
 * Tokens are combined with AND: "pdf jpg" must match both, which is what makes
 * two-format queries ("excel csv") land on the right converter instead of
 * returning everything mentioning Excel. A record scoring zero on any token is
 * dropped entirely.
 */
export function searchTools(
  records: readonly SearchRecord[],
  query: string,
  limit = 8,
): SearchHit[] {
  const tokens = tokenize(query).slice(0, MAX_QUERY_TOKENS);
  if (tokens.length === 0) return [];

  const folded = fold(query.trim());
  const slugForm = folded.replace(/[^a-z0-9]+/g, "-");
  const hits: SearchHit[] = [];

  for (const entry of prepare(records)) {
    let score = 0;
    let matchedAll = true;

    for (const token of tokens) {
      const tokenScore = bestTokenScore(token, entry);
      if (tokenScore === 0) {
        matchedAll = false;
        break;
      }
      score += tokenScore;
    }
    if (!matchedAll) continue;

    if (entry.foldedSlug === slugForm) score += BONUS.slugExact;
    if (entry.foldedTitle.startsWith(folded)) score += BONUS.titlePrefix;
    if (entry.record.featured) score += BONUS.featured;

    hits.push({ record: entry.record, score });
  }

  // Deterministic ordering: score, then curation, then the shortest (most
  // general) title, then slug. Stable across builds and across locales, which
  // keeps the catalogue tests meaningful.
  hits.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.record.featured) - Number(a.record.featured) ||
      a.record.title.length - b.record.title.length ||
      a.record.slug.localeCompare(b.record.slug),
  );

  return hits.slice(0, limit);
}

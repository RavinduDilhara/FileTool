/**
 * Parses user-entered page specs like "1-3, 5, 8-" into zero-based indices.
 *
 * Shared by split / rotate / delete-pages / extract-pages, so the syntax,
 * the validation and the error keys are defined exactly once.
 *
 * Accepted: "1-3,5", "2", "4-" (to the end), "-3" (from the start), "" or "all".
 * Input is 1-based because that is what page numbers mean to a user; output is
 * zero-based because that is what pdf-lib wants.
 */

const ALL = /^\s*(all)?\s*$/i;

/** One comma-separated group, still as a list of indices. */
export type PageGroup = number[];

export function parsePageRangeGroups(
  spec: string,
  pageCount: number,
): PageGroup[] {
  if (pageCount < 1) throw new Error("errors.noReadablePages");
  if (ALL.test(spec)) {
    return [Array.from({ length: pageCount }, (_, i) => i)];
  }

  const groups: PageGroup[] = [];

  for (const rawPart of spec.split(",")) {
    const part = rawPart.trim();
    if (part === "") continue;

    const match = /^(\d*)\s*(-)?\s*(\d*)$/.exec(part);
    if (!match || (match[1] === "" && match[3] === "")) {
      throw new Error(`errors.invalidPageRange:${part}`);
    }

    const [, rawStart, dash, rawEnd] = match;
    const start = rawStart === "" ? 1 : Number(rawStart);
    const end = dash ? (rawEnd === "" ? pageCount : Number(rawEnd)) : start;

    if (start < 1 || end < 1) {
      throw new Error(`errors.invalidPageRange:${part}`);
    }
    if (start > end) {
      throw new Error(`errors.descendingPageRange:${part}`);
    }
    if (end > pageCount) {
      throw new Error(`errors.pageOutOfRange:${end}`);
    }

    const group: PageGroup = [];
    for (let page = start; page <= end; page += 1) group.push(page - 1);
    groups.push(group);
  }

  if (groups.length === 0) throw new Error("errors.emptyPageRange");
  return groups;
}

/** Flattened, sorted, de-duplicated zero-based indices. */
export function parsePageRanges(spec: string, pageCount: number): number[] {
  const flat = parsePageRangeGroups(spec, pageCount).flat();
  return [...new Set(flat)].sort((a, b) => a - b);
}

/** The complement of a spec — the pages NOT listed. Used by delete-pages. */
export function invertPageRanges(spec: string, pageCount: number): number[] {
  const selected = new Set(parsePageRanges(spec, pageCount));
  const kept: number[] = [];
  for (let i = 0; i < pageCount; i += 1) if (!selected.has(i)) kept.push(i);
  return kept;
}

/** Zero-padded sibling names: report-01.pdf, report-02.pdf … */
export function numberedName(
  baseName: string,
  index: number,
  total: number,
  extension: string,
): string {
  const stem = baseName.replace(/\.[^.]+$/, "");
  const width = String(total).length;
  return `${stem}-${String(index + 1).padStart(width, "0")}.${extension}`;
}

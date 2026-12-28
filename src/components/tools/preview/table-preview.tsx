"use client";

import { useCallback, useEffect, useState } from "react";
import { useDynamicTranslations } from "@/i18n/dynamic";
import { Button } from "@/components/ui/button";
import type { TableSlice } from "@/lib/files/tabular-csv";
import type { OutputFile } from "@/types/processor";

const SHEET_MIMES = new Set([
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
]);

/**
 * Table preview for CSV and spreadsheet results.
 *
 * The two parsers load from different modules and the heavier one is OPT-IN:
 *
 * - CSV parses on sight with papaparse (~20 kB) and replaces what used to be a
 *   wall of raw commas.
 * - A workbook needs SheetJS (~400 kB). Downloading that automatically to show
 *   a user the table they just converted *from* is a bad trade, so it sits
 *   behind a button and the cost is the user's choice.
 *
 * Every piece of state is tagged with the output it belongs to and then DERIVED
 * back against the current prop. Resetting state in an effect when `output`
 * changes is the obvious alternative and is wrong twice over: it fires a
 * cascading render, and it cannot tell a genuinely new output from a re-run
 * that produced the same file name.
 */
export function TablePreview({ output }: { output: OutputFile }) {
  const t = useDynamicTranslations();
  const isSheet = SHEET_MIMES.has(output.mime);
  const [parsed, setParsed] = useState<{
    output: OutputFile;
    slice: TableSlice;
  } | null>(null);
  const [failedFor, setFailedFor] = useState<OutputFile | null>(null);
  const [requested, setRequested] = useState<OutputFile | null>(null);

  /** Opt-in path: SheetJS, loaded from a click rather than from a render. */
  const loadWorkbook = useCallback(async (target: OutputFile): Promise<void> => {
    try {
      const { sliceWorkbook } = await import("@/lib/files/tabular-sheet");
      setParsed({ output: target, slice: sliceWorkbook(target.data) });
    } catch {
      setFailedFor(target);
    }
  }, []);

  useEffect(() => {
    // Only the cheap parser runs unasked, and it is imported HERE rather than
    // behind a shared helper, so the CSV path's chunk never reaches SheetJS.
    if (isSheet) return;

    let cancelled = false;
    void (async () => {
      try {
        const { sliceCsv } = await import("@/lib/files/tabular-csv");
        if (!cancelled) setParsed({ output, slice: sliceCsv(output.data) });
      } catch {
        if (!cancelled) setFailedFor(output);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isSheet, output]);

  const slice = parsed?.output === output ? parsed.slice : null;
  const failed = failedFor === output;
  const busy = requested === output && !slice && !failed;

  if (failed) {
    return (
      <p className="text-xs text-slate-500">{t("common.previewUnavailable")}</p>
    );
  }

  if (!slice) {
    return isSheet ? (
      <Button
        variant="secondary"
        size="sm"
        disabled={busy}
        onClick={() => {
          setRequested(output);
          void loadWorkbook(output);
        }}
      >
        {t("common.showPreview")}
      </Button>
    ) : null;
  }

  const [header, ...body] = slice.rows;
  if (!header) {
    return <p className="text-xs text-slate-500">{t("common.previewEmpty")}</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="max-h-80 overflow-auto rounded-md border border-slate-200">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-slate-50">
            <tr>
              {header.map((cell, index) => (
                <th
                  key={index}
                  scope="col"
                  className="whitespace-nowrap border-b border-slate-200 px-3 py-2 font-medium text-slate-700"
                >
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((row, rowIndex) => (
              <tr key={rowIndex} className="even:bg-slate-50/60">
                {header.map((_, columnIndex) => (
                  <td
                    key={columnIndex}
                    className="whitespace-nowrap px-3 py-1.5 text-slate-600"
                  >
                    {row[columnIndex] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {slice.truncatedRows || slice.truncatedColumns ? (
        <p className="text-xs text-slate-500">
          {t("common.previewTruncated", { rows: body.length })}
        </p>
      ) : null}
    </div>
  );
}

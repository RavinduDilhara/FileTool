"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { useDynamicTranslations } from "@/i18n/dynamic";
import { Download, FileArchive, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { OutputPreview } from "@/components/tools/preview";
import { downloadOutput } from "@/lib/files/download";
import { formatBytes } from "@/lib/files/format";
import { parseMessageKey } from "@/lib/message-keys";
import type { OutputFile } from "@/types/processor";
import type { RunFailure, RunSummary } from "@/types/run";

export function ResultPanel({
  outputs,
  warnings,
  failures,
  summary,
  slug,
}: {
  outputs: OutputFile[];
  warnings: string[];
  failures: RunFailure[];
  summary: RunSummary | null;
  /** Names the archive, e.g. `split-pdf.zip`. */
  slug: string;
}) {
  const t = useDynamicTranslations();
  const locale = useLocale();
  const [zipping, setZipping] = useState(false);
  const [zipFailed, setZipFailed] = useState(false);

  if (outputs.length === 0) return null;

  /**
   * One archive, replacing the old loop of `downloadOutput` calls spaced 300 ms
   * apart. Browsers block rapid successive downloads, so that version silently
   * lost files past the first few - the user had no way to know which.
   *
   * fflate is imported here and nowhere else, so a single-output tool never
   * fetches it.
   */
  async function downloadZip() {
    setZipping(true);
    setZipFailed(false);
    try {
      const { createZipArchive } = await import("@/lib/files/zip");
      // Yield once so the button's disabled state paints before zipSync blocks.
      await new Promise((resolve) => setTimeout(resolve, 0));
      downloadOutput(createZipArchive(outputs, slug));
    } catch {
      setZipFailed(true);
    } finally {
      setZipping(false);
    }
  }

  const partial = summary !== null && summary.completed < summary.total;

  return (
    <section className="flex flex-col gap-4" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight text-slate-900">
          {outputs.length === 1
            ? t("common.resultReady")
            : t("common.resultsReady", { count: outputs.length })}
        </h2>
        {outputs.length > 1 ? (
          <Button
            variant="secondary"
            disabled={zipping}
            onClick={() => void downloadZip()}
          >
            <FileArchive className="size-4" aria-hidden />
            {zipping
              ? t("common.preparingZip")
              : t("common.downloadZip", { count: outputs.length })}
          </Button>
        ) : null}
      </div>

      {/* A cancelled or partly-failed batch still delivers what finished; say
          plainly how much of the job that was. */}
      {summary !== null && (partial || summary.aborted) ? (
        <Alert tone="warning">
          {summary.aborted
            ? t("common.cancelledPartial", {
                done: summary.completed,
                total: summary.total,
              })
            : t("common.partialSuccess", {
                done: summary.completed,
                total: summary.total,
              })}
        </Alert>
      ) : null}

      {failures.length > 0 ? (
        <Alert tone="error" title={t("common.failedFiles")}>
          <ul className="list-inside list-disc">
            {failures.map((failure) => (
              <li key={failure.label}>
                <span className="font-medium">{failure.label}</span>
                {" — "}
                {t(failure.error.messageKey, failure.error.values ?? {})}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {zipFailed ? <Alert tone="error">{t("errors.zipFailed")}</Alert> : null}

      {warnings.length > 0 ? (
        <Alert tone="warning" title={t("common.warnings")}>
          <ul className="list-inside list-disc">
            {warnings.map((warning) => {
              const { key, values } = parseMessageKey(
                warning,
                "warnings.unknown",
                "warnings.",
              );
              return <li key={warning}>{t(key, values)}</li>;
            })}
          </ul>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-3">
        {outputs.map((output) => (
          <div
            key={output.name}
            className="flex flex-col gap-3 rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/60 to-white p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{output.name}</p>
                <p className="text-xs text-slate-500">
                  {formatBytes(output.data.byteLength, locale)}
                </p>
              </div>
              {output.mime === "application/pdf" ? (
                <Button
                  variant="secondary"
                  onClick={() => printOutput(output)}
                  title={t("common.print")}
                >
                  <Printer className="size-4" aria-hidden />
                  {t("common.print")}
                </Button>
              ) : null}
              <Button onClick={() => downloadOutput(output)}>
                <Download className="size-4" aria-hidden />
                {t("common.download")}
              </Button>
            </div>
            <OutputPreview output={output} />
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Print a finished PDF without downloading it first.
 *
 * Loaded into an offscreen iframe and printed from there, rather than opened
 * in a new tab: a tab needs a popup allowance the user has not given, and
 * `window.print()` on this page would print the site around the document.
 *
 * The object URL and the frame are released once the print dialog closes -
 * which is what `afterprint` reports - with a timeout as a backstop, because
 * a browser that never fires it would otherwise leak the whole file.
 */
function printOutput(output: OutputFile) {
  const url = URL.createObjectURL(new Blob([output.data as BlobPart], { type: output.mime }));

  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  frame.style.visibility = "hidden";

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    URL.revokeObjectURL(url);
    frame.remove();
  };

  frame.onload = () => {
    try {
      const view = frame.contentWindow;
      if (!view) return release();
      view.addEventListener("afterprint", release, { once: true });
      view.focus();
      view.print();
      // Backstop: not every browser fires `afterprint`, and some fire it
      // before the dialog has really closed.
      setTimeout(release, 60_000);
    } catch {
      release();
    }
  };

  frame.src = url;
  document.body.append(frame);
}

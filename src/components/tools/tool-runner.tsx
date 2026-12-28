"use client";

import { useDynamicTranslations } from "@/i18n/dynamic";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Alert } from "@/components/ui/alert";
import { ToolUploader } from "@/components/tools/tool-uploader";
import { SettingsPanel } from "@/components/tools/settings-panel";
import { CustomPanel, customUiFor } from "@/components/tools/custom";
import { ResultPanel } from "@/components/tools/result-panel";
import { useToolRun } from "@/hooks/use-tool-run";
import type { ToolConfig } from "@/types/tool";

/**
 * THE client boundary. Everything above this (page shell, headings, how-to,
 * FAQ, footer) stays a Server Component and ships as pure HTML, so the static
 * marketing content on 100+ tool pages costs no JavaScript.
 */
export function ToolRunner({ tool }: { tool: ToolConfig }) {
  const t = useDynamicTranslations();
  const { state, addFiles, removeFile, setOption, start, cancel, reset, getFile } =
    useToolRun(tool);

  /*
   * The `customUi` seam. A handful of tools cannot express their settings as
   * a schema - the fields live inside the uploaded document, or the "setting"
   * is a signature drawn with a finger. Those get a bespoke panel here and
   * reuse everything else: uploader, worker dispatch, progress, cancellation,
   * results and download.
   */
  const customUi = customUiFor(tool);
  const firstFile = state.files[0] ? getFile(state.files[0].id) : undefined;

  const isRunning = state.status === "running";
  const canStart =
    state.status === "ready" ||
    (state.status === "done" && state.files.length > 0);

  return (
    <div className="flex flex-col gap-6 rounded-3xl border border-slate-200/70 bg-white/90 p-5 shadow-card backdrop-blur-sm sm:p-7">
      <ToolUploader
        tool={tool}
        files={state.files}
        disabled={isRunning}
        onFiles={addFiles}
        onRemove={removeFile}
      />

      {customUi && firstFile ? (
        <CustomPanel
          kind={customUi}
          // Remount on a different file: the panel reads the document in an
          // effect, and keying on identity is clearer than guarding inside it.
          key={state.files[0]?.id}
          file={firstFile}
          options={state.options}
          disabled={isRunning}
          setOption={setOption}
        />
      ) : null}

      {!customUi && tool.settings && state.files.length > 0 ? (
        <SettingsPanel
          fields={tool.settings}
          values={state.options}
          disabled={isRunning}
          translationKey={tool.translationKey}
          onChange={setOption}
        />
      ) : null}

      {state.error ? (
        <Alert tone="error">
          {t(state.error.messageKey, state.error.values ?? {})}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="lg"
          disabled={!canStart}
          onClick={() => void start()}
        >
          {t("common.convert")}
        </Button>

        {isRunning ? (
          <Button variant="secondary" size="lg" onClick={cancel}>
            {t("common.cancel")}
          </Button>
        ) : null}

        {state.files.length > 0 && !isRunning ? (
          <Button variant="ghost" size="lg" onClick={reset}>
            {t("common.clearFiles")}
          </Button>
        ) : null}
      </div>

      {isRunning ? (
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 text-sm font-medium text-brand-700">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {state.progress.stepKey
              ? t(state.progress.stepKey, state.progress.stepValues ?? {})
              : t("common.processing")}
          </p>
          <Progress
            value={state.progress.fraction}
            label={t("common.processing")}
          />
        </div>
      ) : null}

      {state.status === "done" ? (
        <ResultPanel
          outputs={state.outputs}
          warnings={state.warnings}
          failures={state.failures}
          summary={state.summary}
          slug={tool.slug}
        />
      ) : null}
    </div>
  );
}

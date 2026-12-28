"use client";

import dynamic from "next/dynamic";
import type { ToolConfig } from "@/types/tool";

/**
 * The `customUi` dispatch.
 *
 * `ToolConfig.customUi` replaces the schema-driven `<SettingsPanel>` for the
 * exceptional tools whose "settings" are a drawn signature or forty form
 * fields read out of the document itself. Everything else about the tool -
 * the uploader, worker dispatch, progress, cancellation, results, download,
 * ZIP - is unchanged, which is the whole point of putting the seam here
 * rather than building a second pipeline.
 *
 * Every panel is a `dynamic()` import with no static re-export, so the
 * signature pad and the form reader stay out of the other 27 tools' bundles.
 */
export type CustomPanelProps = {
  /** The first selected file. The panel is not rendered until one exists. */
  file: File;
  options: Record<string, unknown>;
  disabled: boolean;
  setOption: (name: string, value: unknown) => void;
};

const PANELS = {
  "pdf-form": dynamic(() =>
    import("./pdf-form-panel").then((m) => m.PdfFormPanel),
  ),
  "pdf-sign": dynamic(() =>
    import("./pdf-sign-panel").then((m) => m.PdfSignPanel),
  ),
  "pdf-editor": dynamic(() =>
    import("./editor/pdf-editor-panel").then((m) => m.PdfEditorPanel),
  ),
} satisfies Record<string, unknown>;

export type CustomUiName = keyof typeof PANELS;

export function isCustomUi(value: string | undefined): value is CustomUiName {
  return value !== undefined && value in PANELS;
}

export function CustomPanel({
  kind,
  ...props
}: CustomPanelProps & { kind: CustomUiName }) {
  const Panel = PANELS[kind];
  return <Panel {...props} />;
}

/** Narrow a ToolConfig to its panel, if it has one. */
export function customUiFor(tool: ToolConfig): CustomUiName | null {
  return isCustomUi(tool.customUi) ? tool.customUi : null;
}

import type { Processor } from "@/types/processor";
import type { ToolConfig } from "@/types/tool";
import type { RunError } from "@/types/run";

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
}

/**
 * Validate a selection against the tool config and the processor's own limits.
 * Returns a translation-key error, never a hard-coded English string.
 *
 * `limits` is optional so validation can run before the processor module has
 * been fetched — the config-level checks are the ones the user hits in practice.
 *
 * This validates ONE unit of work, not a whole selection. Since Phase 3 any
 * tool accepts a multi-file selection: a one-file processor gets one run per
 * file, so `maxFiles` and `maxTotalBytes` are checked per run. There is
 * deliberately no "this tool takes a single file" rejection left.
 */
export function validateSelection(
  files: File[],
  tool: ToolConfig,
  limits?: Processor<never>["limits"],
): RunError | null {
  if (files.length === 0) return { messageKey: "errors.noFileSelected" };

  const maxFiles = limits?.maxFiles;
  if (maxFiles !== undefined && files.length > maxFiles) {
    return { messageKey: "errors.tooManyFiles", values: { max: maxFiles } };
  }

  for (const file of files) {
    const ext = extensionOf(file.name);
    const extOk = tool.acceptedExtensions.includes(ext);
    // Browsers disagree on MIME for office formats, so the extension is the
    // primary signal and MIME only an additional accept-list, never a veto.
    const mimeOk =
      tool.acceptedMimeTypes.length === 0 ||
      tool.acceptedMimeTypes.includes(file.type);

    if (!extOk && !mimeOk) {
      return {
        messageKey: "errors.unsupportedType",
        values: {
          name: file.name,
          accepted: tool.acceptedExtensions.join(", "),
        },
      };
    }
    if (file.size === 0) {
      return { messageKey: "errors.emptyFile", values: { name: file.name } };
    }
  }

  const maxTotal = limits?.maxTotalBytes;
  if (maxTotal !== undefined) {
    const total = files.reduce((sum, f) => sum + f.size, 0);
    if (total > maxTotal) {
      return { messageKey: "errors.tooLarge", values: { max: maxTotal } };
    }
  }

  return null;
}

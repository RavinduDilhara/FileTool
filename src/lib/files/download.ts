import type { OutputFile } from "@/types/processor";

/**
 * Trigger a save. The object URL is revoked on the next task — revoking
 * synchronously cancels the download in Safari.
 */
export function downloadOutput(output: OutputFile): void {
  const blob = new Blob([output.data as BlobPart], { type: output.mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = output.name;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Create a preview URL plus its disposer. Callers MUST invoke the disposer in
 * effect cleanup — leaked object URLs pin the whole buffer in memory.
 */
export function createPreviewUrl(output: OutputFile): {
  url: string;
  revoke: () => void;
} {
  const blob = new Blob([output.data as BlobPart], { type: output.mime });
  const url = URL.createObjectURL(blob);
  return { url, revoke: () => URL.revokeObjectURL(url) };
}

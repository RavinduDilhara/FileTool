"use client";

import { useLocale, useTranslations } from "next-intl";
import { DropZone } from "@/components/common/drop-zone";
import { FileRow } from "@/components/common/file-row";
import { formatBytes } from "@/lib/files/format";
import type { SelectedFile } from "@/types/run";
import type { ToolConfig } from "@/types/tool";

/**
 * Layer 3: DropZone wired to a ToolConfig's accept list.
 *
 * Every tool accepts a multi-file selection. For a combining tool that is one
 * run over the whole set; for a one-file tool the batch queue runs it once per
 * file. Either way the uploader looks the same, so `multiple` is no longer a
 * user-visible distinction.
 */
export function ToolUploader({
  tool,
  files,
  disabled,
  onFiles,
  onRemove,
}: {
  tool: ToolConfig;
  files: SelectedFile[];
  disabled: boolean;
  onFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const accept = [...tool.acceptedExtensions, ...tool.acceptedMimeTypes].join(",");

  return (
    <div className="flex flex-col gap-4">
      <DropZone
        accept={accept}
        multiple
        disabled={disabled}
        label={t("common.dragAndDrop")}
        hint={
          // base64-encode accepts anything, so there is no format list to show.
          tool.acceptedExtensions.length === 0
            ? t("common.anyFormat")
            : t("common.supportedFormats", {
                formats: tool.acceptedExtensions.join(", "),
              })
        }
        browseLabel={t("common.selectFile")}
        onFiles={onFiles}
      />

      {files.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {files.map((file) => (
            <FileRow
              key={file.id}
              name={file.name}
              size={formatBytes(file.size, locale)}
              removeLabel={t("common.remove")}
              onRemove={disabled ? undefined : () => onRemove(file.id)}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

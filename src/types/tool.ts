import type { ProcessorId } from "@/lib/processors/registry";
import type { IconName } from "@/types/icon";

export type CategoryId =
  | "pdf"
  | "word"
  | "excel"
  | "csv"
  | "image"
  | "text"
  | "other";

/**
 * Schema-driven settings. One <SettingsPanel> renders all of these, so adding a
 * tool with options requires no new React code.
 */
export type SettingField =
  | {
      kind: "select";
      name: string;
      defaultValue: string;
      options: { value: string; labelKey: string }[];
    }
  | { kind: "toggle"; name: string; defaultValue: boolean }
  | {
      kind: "number";
      name: string;
      defaultValue: number;
      min: number;
      max: number;
      step?: number;
    }
  | { kind: "text"; name: string; defaultValue: string; placeholderKey?: string };

/**
 * The registry entry. Deliberately holds NO user-visible strings — those live in
 * `messages/<locale>.json` under `tools.<translationKey>`, so one tool is
 * configured once and translated four times.
 */
export type ToolConfig = {
  slug: string;
  category: CategoryId;
  /** Key into `messages.tools.*`. Stable across locales. */
  translationKey: string;
  /** Lucide icon, checked against the explicit map in components/common/icon. */
  icon: IconName;
  /** Accepted extensions, lower-case with leading dot. Used for the file input. */
  acceptedExtensions: string[];
  /** Accepted MIME types; empty means "trust the extension" (e.g. .csv). */
  acceptedMimeTypes: string[];
  outputExtension: string;
  /**
   * Extra match tokens for the search index, NOT translated. Only for technical
   * aliases that are spelled the same in every locale: format names and
   * developer jargon ("minify", "prettify"). Locale-specific synonyms belong in
   * the message catalogue, where the tool's title and description already feed
   * the index.
   */
  searchTerms?: string[];
  /** Type-safe: an unknown slug cannot resolve to an arbitrary function. */
  processor: ProcessorId;
  settings?: SettingField[];
  /**
   * Key into the SHARED long-form content families: `howTo.<contentKey>.*` and
   * `faq.<contentKey>.*`. Tools in one family give the same instructions and
   * answer the same questions, so 27 tools need 9 content families rather than
   * 27 how-to blocks and 27 FAQ blocks.
   *
   * One key drives both deliberately. A separate `faqKey` would be free to
   * drift out of step with `howToKey` while still type-checking.
   */
  contentKey: string;
  /** Multi-file tools (merge, batch-native) accept a whole set at once. */
  multiple?: boolean;
  featured?: boolean;
  /**
   * Replaces the schema-driven settings panel with a bespoke UI while reusing
   * the uploader, worker dispatch, progress, cancellation and download. Only
   * for the exceptional few whose "settings" cannot be expressed as a form:
   * the fields read out of a PDF's own AcroForm, or a drawn signature.
   *
   * Must match a key of the PANELS map in components/tools/custom.
   */
  customUi?: "pdf-form" | "pdf-sign" | "pdf-editor";
};

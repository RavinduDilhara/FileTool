import type { SettingField, ToolConfig } from "@/types/tool";

/**
 * The tool registry: pure data. No user-visible strings, no imports of
 * converter libraries.
 *
 * Several tools deliberately share one processor with different defaults
 * (jpg-to-png, png-to-jpg and webp-to-jpg are all `imageConvert`). Each gets
 * its own indexable page and its own search intent, with one code path behind
 * them — registry entries are not 1:1 with processors.
 */

const MIME = {
  pdf: "application/pdf",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  csv: "text/csv",
  json: "application/json",
  text: "text/plain",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
} as const;

const PAGES_FIELD: SettingField = {
  kind: "text",
  name: "pages",
  defaultValue: "all",
  placeholderKey: "settings.pages.placeholder",
};

const indentField = (name = "indent"): SettingField => ({
  kind: "select",
  name,
  defaultValue: "2",
  options: [
    { value: "2", labelKey: "settings.indent.options.two" },
    { value: "4", labelKey: "settings.indent.options.four" },
    { value: "tab", labelKey: "settings.indent.options.tab" },
  ],
});

const shapeField: SettingField = {
  kind: "select",
  name: "shape",
  defaultValue: "records",
  options: [
    { value: "records", labelKey: "settings.shape.options.records" },
    { value: "arrays", labelKey: "settings.shape.options.arrays" },
  ],
};

const sheetsField: SettingField = {
  kind: "select",
  name: "sheets",
  defaultValue: "first",
  options: [
    { value: "first", labelKey: "settings.sheets.options.first" },
    { value: "all", labelKey: "settings.sheets.options.all" },
  ],
};

const delimiterField = (includeAuto: boolean): SettingField => ({
  kind: "select",
  name: "delimiter",
  defaultValue: includeAuto ? "auto" : "comma",
  options: [
    ...(includeAuto
      ? [{ value: "auto", labelKey: "settings.delimiter.options.auto" }]
      : []),
    { value: "comma", labelKey: "settings.delimiter.options.comma" },
    { value: "semicolon", labelKey: "settings.delimiter.options.semicolon" },
    { value: "tab", labelKey: "settings.delimiter.options.tab" },
    { value: "pipe", labelKey: "settings.delimiter.options.pipe" },
  ],
});

const qualityField: SettingField = {
  kind: "number",
  name: "quality",
  defaultValue: 80,
  min: 1,
  max: 100,
};

const pageSizeFields: SettingField[] = [
  {
    kind: "select",
    name: "pageSize",
    defaultValue: "fit",
    options: [
      { value: "fit", labelKey: "settings.pageSize.options.fit" },
      { value: "a4", labelKey: "settings.pageSize.options.a4" },
      { value: "letter", labelKey: "settings.pageSize.options.letter" },
    ],
  },
  { kind: "number", name: "margin", defaultValue: 24, min: 0, max: 144 },
];

const renderFields = (defaultFormat: "jpeg" | "png"): SettingField[] => [
  { kind: "number", name: "scale", defaultValue: 2, min: 1, max: 4, step: 0.5 },
  ...(defaultFormat === "jpeg" ? [qualityField] : []),
  PAGES_FIELD,
];

export const tools: ToolConfig[] = [
  // ---------------------------------------------------------------- PDF
  {
    slug: "merge-pdf",
    category: "pdf",
    translationKey: "mergePdf",
    icon: "Combine",
    acceptedExtensions: [".pdf"],
    acceptedMimeTypes: [MIME.pdf],
    outputExtension: "pdf",
    processor: "mergePdf",
    multiple: true,
    featured: true,
    contentKey: "mergeFiles",
    settings: [
      { kind: "toggle", name: "addBookmarkPerFile", defaultValue: false },
    ],
  },
  {
    slug: "split-pdf",
    category: "pdf",
    translationKey: "splitPdf",
    icon: "Scissors",
    acceptedExtensions: [".pdf"],
    acceptedMimeTypes: [MIME.pdf],
    outputExtension: "pdf",
    processor: "splitPdf",
    featured: true,
    contentKey: "pageSelection",
    settings: [
      {
        kind: "select",
        name: "mode",
        defaultValue: "everyPage",
        options: [
          { value: "everyPage", labelKey: "settings.mode.options.everyPage" },
          { value: "ranges", labelKey: "settings.mode.options.ranges" },
        ],
      },
      PAGES_FIELD,
    ],
  },
  {
    slug: "rotate-pdf",
    category: "pdf",
    translationKey: "rotatePdf",
    icon: "RotateCw",
    acceptedExtensions: [".pdf"],
    acceptedMimeTypes: [MIME.pdf],
    outputExtension: "pdf",
    processor: "rotatePdf",
    contentKey: "pageSelection",
    settings: [
      {
        kind: "select",
        name: "angle",
        defaultValue: "90",
        options: [
          { value: "90", labelKey: "settings.angle.options.d90" },
          { value: "180", labelKey: "settings.angle.options.d180" },
          { value: "270", labelKey: "settings.angle.options.d270" },
        ],
      },
      PAGES_FIELD,
    ],
  },
  {
    slug: "delete-pdf-pages",
    category: "pdf",
    translationKey: "deletePdfPages",
    icon: "Trash2",
    acceptedExtensions: [".pdf"],
    acceptedMimeTypes: [MIME.pdf],
    outputExtension: "pdf",
    processor: "deletePdfPages",
    contentKey: "pageSelection",
    settings: [{ ...PAGES_FIELD, defaultValue: "" }],
  },
  {
    slug: "extract-pdf-pages",
    category: "pdf",
    translationKey: "extractPdfPages",
    icon: "FileOutput",
    acceptedExtensions: [".pdf"],
    acceptedMimeTypes: [MIME.pdf],
    outputExtension: "pdf",
    processor: "extractPdfPages",
    contentKey: "pageSelection",
    settings: [{ ...PAGES_FIELD, defaultValue: "" }],
  },
  {
    /*
     * The all-in-one editor. Every other PDF tool here does one thing and is
     * a better landing page for it; this is the one people arrive at already
     * knowing they want to "edit a PDF" without being able to name the
     * operation. It reuses the same processors and the same worker - only the
     * panel is different.
     */
    slug: "pdf-editor",
    category: "pdf",
    translationKey: "pdfEditor",
    icon: "SquarePen",
    acceptedExtensions: [".pdf"],
    acceptedMimeTypes: [MIME.pdf],
    outputExtension: "pdf",
    processor: "editPdf",
    contentKey: "pdfEditor",
    customUi: "pdf-editor",
    searchTerms: [
      "edit",
      "editor",
      "annotate",
      "markup",
      "highlight",
      "redact",
      "draw",
      "retype",
      "replace",
      "link",
      "insert",
      "search",
      "stamp",
      "acroform",
    ],
    featured: true,
  },
  {
    slug: "fill-pdf-form",
    category: "pdf",
    translationKey: "fillPdfForm",
    icon: "FileText",
    acceptedExtensions: [".pdf"],
    acceptedMimeTypes: [MIME.pdf],
    outputExtension: "pdf",
    processor: "fillPdfForm",
    contentKey: "pdfEdit",
    customUi: "pdf-form",
    searchTerms: ["acroform", "form", "fillable"],
    featured: true,
  },
  {
    slug: "sign-pdf",
    category: "pdf",
    translationKey: "signPdf",
    icon: "PenLine",
    acceptedExtensions: [".pdf"],
    acceptedMimeTypes: [MIME.pdf],
    outputExtension: "pdf",
    processor: "signPdf",
    contentKey: "pdfEdit",
    customUi: "pdf-sign",
    searchTerms: ["signature", "esign", "annotate", "stamp"],
    featured: true,
  },
  {
    slug: "jpg-to-pdf",
    category: "pdf",
    translationKey: "jpgToPdf",
    icon: "FileImage",
    acceptedExtensions: [".jpg", ".jpeg"],
    acceptedMimeTypes: [MIME.jpeg],
    outputExtension: "pdf",
    processor: "imageToPdf",
    multiple: true,
    featured: true,
    contentKey: "imagesToPdf",
    settings: pageSizeFields,
  },
  {
    slug: "png-to-pdf",
    category: "pdf",
    translationKey: "pngToPdf",
    icon: "FileImage",
    acceptedExtensions: [".png"],
    acceptedMimeTypes: [MIME.png],
    outputExtension: "pdf",
    processor: "imageToPdf",
    multiple: true,
    contentKey: "imagesToPdf",
    settings: pageSizeFields,
  },
  {
    slug: "image-to-pdf",
    category: "pdf",
    translationKey: "imageToPdf",
    icon: "FileImage",
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp"],
    acceptedMimeTypes: [MIME.jpeg, MIME.png, MIME.webp],
    outputExtension: "pdf",
    processor: "imageToPdf",
    multiple: true,
    contentKey: "imagesToPdf",
    settings: pageSizeFields,
  },
  {
    slug: "pdf-to-jpg",
    category: "pdf",
    translationKey: "pdfToJpg",
    icon: "Images",
    acceptedExtensions: [".pdf"],
    acceptedMimeTypes: [MIME.pdf],
    outputExtension: "jpg",
    processor: "pdfToImage",
    featured: true,
    contentKey: "pdfToImages",
    settings: [
      {
        kind: "select",
        name: "format",
        defaultValue: "jpeg",
        options: [
          { value: "jpeg", labelKey: "settings.format.options.jpeg" },
          { value: "png", labelKey: "settings.format.options.png" },
        ],
      },
      ...renderFields("jpeg"),
    ],
  },
  {
    slug: "pdf-to-png",
    category: "pdf",
    translationKey: "pdfToPng",
    icon: "Images",
    acceptedExtensions: [".pdf"],
    acceptedMimeTypes: [MIME.pdf],
    outputExtension: "png",
    processor: "pdfToImage",
    contentKey: "pdfToImages",
    settings: [
      {
        kind: "select",
        name: "format",
        defaultValue: "png",
        options: [
          { value: "png", labelKey: "settings.format.options.png" },
          { value: "jpeg", labelKey: "settings.format.options.jpeg" },
        ],
      },
      ...renderFields("png"),
    ],
  },

  // -------------------------------------------------------------- Image
  {
    slug: "jpg-to-png",
    category: "image",
    translationKey: "jpgToPng",
    icon: "Image",
    acceptedExtensions: [".jpg", ".jpeg"],
    acceptedMimeTypes: [MIME.jpeg],
    outputExtension: "png",
    processor: "imageConvert",
    multiple: true,
    contentKey: "imageConvert",
    settings: [
      { kind: "select", name: "format", defaultValue: "png", options: [
        { value: "png", labelKey: "settings.format.options.png" },
      ] },
      qualityField,
    ],
  },
  {
    slug: "png-to-jpg",
    category: "image",
    translationKey: "pngToJpg",
    icon: "Image",
    acceptedExtensions: [".png"],
    acceptedMimeTypes: [MIME.png],
    outputExtension: "jpg",
    processor: "imageConvert",
    multiple: true,
    featured: true,
    contentKey: "imageConvert",
    settings: [
      { kind: "select", name: "format", defaultValue: "jpeg", options: [
        { value: "jpeg", labelKey: "settings.format.options.jpeg" },
      ] },
      qualityField,
    ],
  },
  {
    slug: "webp-to-jpg",
    category: "image",
    translationKey: "webpToJpg",
    icon: "Image",
    acceptedExtensions: [".webp"],
    acceptedMimeTypes: [MIME.webp],
    outputExtension: "jpg",
    processor: "imageConvert",
    multiple: true,
    contentKey: "imageConvert",
    settings: [
      { kind: "select", name: "format", defaultValue: "jpeg", options: [
        { value: "jpeg", labelKey: "settings.format.options.jpeg" },
        { value: "png", labelKey: "settings.format.options.png" },
      ] },
      qualityField,
    ],
  },
  {
    slug: "jpg-to-webp",
    category: "image",
    translationKey: "jpgToWebp",
    icon: "Image",
    acceptedExtensions: [".jpg", ".jpeg"],
    acceptedMimeTypes: [MIME.jpeg],
    outputExtension: "webp",
    processor: "imageConvert",
    multiple: true,
    contentKey: "imageConvert",
    settings: [
      { kind: "select", name: "format", defaultValue: "webp", options: [
        { value: "webp", labelKey: "settings.format.options.webp" },
      ] },
      qualityField,
    ],
  },
  {
    slug: "png-to-webp",
    category: "image",
    translationKey: "pngToWebp",
    icon: "Image",
    acceptedExtensions: [".png"],
    acceptedMimeTypes: [MIME.png],
    outputExtension: "webp",
    processor: "imageConvert",
    multiple: true,
    contentKey: "imageConvert",
    settings: [
      { kind: "select", name: "format", defaultValue: "webp", options: [
        { value: "webp", labelKey: "settings.format.options.webp" },
      ] },
      qualityField,
    ],
  },
  {
    slug: "image-converter",
    category: "image",
    translationKey: "imageConvert",
    icon: "Repeat",
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp"],
    acceptedMimeTypes: [MIME.jpeg, MIME.png, MIME.webp],
    outputExtension: "png",
    processor: "imageConvert",
    multiple: true,
    contentKey: "imageConvert",
    settings: [
      {
        kind: "select",
        name: "format",
        defaultValue: "png",
        options: [
          { value: "png", labelKey: "settings.format.options.png" },
          { value: "jpeg", labelKey: "settings.format.options.jpeg" },
          { value: "webp", labelKey: "settings.format.options.webp" },
        ],
      },
      qualityField,
    ],
  },
  {
    slug: "image-compressor",
    category: "image",
    translationKey: "imageCompress",
    icon: "Minimize2",
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp"],
    acceptedMimeTypes: [MIME.jpeg, MIME.png, MIME.webp],
    outputExtension: "jpg",
    processor: "imageCompress",
    multiple: true,
    featured: true,
    contentKey: "imageCompress",
    settings: [
      qualityField,
      { kind: "number", name: "maxWidth", defaultValue: 0, min: 0, max: 8000 },
      {
        kind: "select",
        name: "format",
        defaultValue: "keep",
        options: [
          { value: "keep", labelKey: "settings.format.options.keep" },
          { value: "jpeg", labelKey: "settings.format.options.jpeg" },
          { value: "webp", labelKey: "settings.format.options.webp" },
        ],
      },
    ],
  },
  {
    slug: "image-resizer",
    category: "image",
    translationKey: "imageResize",
    icon: "Scaling",
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp"],
    acceptedMimeTypes: [MIME.jpeg, MIME.png, MIME.webp],
    outputExtension: "png",
    processor: "imageResize",
    multiple: true,
    contentKey: "imageResize",
    settings: [
      {
        kind: "select",
        name: "mode",
        defaultValue: "fit",
        options: [
          { value: "fit", labelKey: "settings.mode.options.fit" },
          { value: "width", labelKey: "settings.mode.options.width" },
          { value: "height", labelKey: "settings.mode.options.height" },
          { value: "stretch", labelKey: "settings.mode.options.stretch" },
        ],
      },
      { kind: "number", name: "width", defaultValue: 1280, min: 1, max: 10000 },
      { kind: "number", name: "height", defaultValue: 720, min: 1, max: 10000 },
      qualityField,
    ],
  },

  // -------------------------------------------------------------- Excel
  {
    slug: "excel-to-csv",
    category: "excel",
    translationKey: "excelToCsv",
    icon: "Sheet",
    acceptedExtensions: [".xlsx", ".xls"],
    acceptedMimeTypes: [MIME.xlsx, MIME.xls],
    outputExtension: "csv",
    processor: "excelToCsv",
    featured: true,
    contentKey: "spreadsheetConvert",
    settings: [sheetsField, delimiterField(false)],
  },
  {
    slug: "excel-to-json",
    category: "excel",
    translationKey: "excelToJson",
    icon: "Sheet",
    acceptedExtensions: [".xlsx", ".xls"],
    acceptedMimeTypes: [MIME.xlsx, MIME.xls],
    outputExtension: "json",
    processor: "excelToJson",
    contentKey: "spreadsheetConvert",
    settings: [sheetsField, shapeField, indentField()],
  },
  {
    slug: "csv-to-excel",
    category: "excel",
    translationKey: "csvToExcel",
    icon: "Table",
    acceptedExtensions: [".csv", ".tsv", ".txt"],
    acceptedMimeTypes: [MIME.csv, MIME.text],
    outputExtension: "xlsx",
    processor: "csvToExcel",
    featured: true,
    contentKey: "spreadsheetConvert",
    settings: [delimiterField(true)],
  },
  {
    slug: "json-to-excel",
    category: "excel",
    translationKey: "jsonToExcel",
    icon: "Braces",
    acceptedExtensions: [".json"],
    acceptedMimeTypes: [MIME.json],
    outputExtension: "xlsx",
    processor: "jsonToExcel",
    contentKey: "spreadsheetConvert",
  },

  // ---------------------------------------------------------------- CSV
  {
    slug: "csv-to-json",
    category: "csv",
    translationKey: "csvToJson",
    icon: "Table",
    acceptedExtensions: [".csv", ".tsv", ".txt"],
    acceptedMimeTypes: [MIME.csv, MIME.text],
    outputExtension: "json",
    processor: "csvToJson",
    featured: true,
    contentKey: "spreadsheetConvert",
    settings: [shapeField, delimiterField(true), indentField()],
  },
  {
    slug: "json-to-csv",
    category: "csv",
    translationKey: "jsonToCsv",
    icon: "Braces",
    acceptedExtensions: [".json"],
    acceptedMimeTypes: [MIME.json],
    outputExtension: "csv",
    processor: "jsonToCsv",
    contentKey: "spreadsheetConvert",
    settings: [delimiterField(false)],
  },

  // --------------------------------------------------------------- Text
  {
    slug: "json-formatter",
    category: "text",
    translationKey: "jsonFormat",
    icon: "Braces",
    acceptedExtensions: [".json", ".txt"],
    acceptedMimeTypes: [MIME.json, MIME.text],
    outputExtension: "json",
    searchTerms: ["minify", "beautify", "prettify", "pretty", "print"],
    processor: "jsonFormat",
    featured: true,
    contentKey: "textTransform",
    settings: [indentField(), { kind: "toggle", name: "sortKeys", defaultValue: false }],
  },
  {
    slug: "base64-encode",
    category: "text",
    translationKey: "base64Encode",
    icon: "Code",
    acceptedExtensions: [],
    acceptedMimeTypes: [],
    outputExtension: "txt",
    processor: "base64Encode",
    contentKey: "textTransform",
    settings: [
      { kind: "toggle", name: "urlSafe", defaultValue: false },
      { kind: "number", name: "wrap", defaultValue: 0, min: 0, max: 200 },
    ],
  },
  {
    slug: "base64-decode",
    category: "text",
    translationKey: "base64Decode",
    icon: "Code",
    acceptedExtensions: [".txt", ".b64", ".base64"],
    acceptedMimeTypes: [MIME.text],
    outputExtension: "bin",
    processor: "base64Decode",
    contentKey: "textTransform",
    settings: [
      {
        kind: "text",
        name: "outputName",
        defaultValue: "",
        placeholderKey: "settings.outputName.placeholder",
      },
    ],
  },
];

export const toolsBySlug = new Map(tools.map((tool) => [tool.slug, tool]));

export function getTool(slug: string): ToolConfig | undefined {
  return toolsBySlug.get(slug);
}

export function toolsInCategory(category: string): ToolConfig[] {
  return tools.filter((tool) => tool.category === category);
}

export function defaultOptions(tool: ToolConfig): Record<string, unknown> {
  return Object.fromEntries(
    (tool.settings ?? []).map((field) => [field.name, field.defaultValue]),
  );
}

/**
 * Tools to cross-link from a tool page.
 *
 * Relatedness is derived, not hand-maintained: a curated `related: []` array on
 * 27 registry entries would be 27 lists to keep in sync, and the first tool
 * added in a new family would silently be an orphan nobody links to.
 *
 * Shared processor ranks highest because those are the true inverses and
 * siblings a user actually wants next (png-to-jpg from jpg-to-png), then the
 * content family, then the category.
 */
export function relatedTools(tool: ToolConfig, limit = 4): ToolConfig[] {
  const scored = tools
    .filter((candidate) => candidate.slug !== tool.slug)
    .map((candidate) => {
      let score = 0;
      if (candidate.processor === tool.processor) score += 4;
      if (candidate.contentKey === tool.contentKey) score += 2;
      if (candidate.category === tool.category) score += 1;
      return { candidate, score };
    })
    .filter((entry) => entry.score > 0);

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.candidate.featured) - Number(a.candidate.featured) ||
      a.candidate.slug.localeCompare(b.candidate.slug),
  );

  return scored.slice(0, limit).map((entry) => entry.candidate);
}

/** Tools marked `featured`, in registry order. Drives the homepage shortlist. */
export function featuredTools(): ToolConfig[] {
  return tools.filter((tool) => tool.featured === true);
}

/**
 * Whether the processor takes the whole selection in ONE run.
 *
 * True for tools that combine inputs (merge PDF, images to PDF) and for the
 * image tools, which already loop internally - their progress messages count
 * "image 3 of 12". False for every one-file processor, which is what lets the
 * batch queue turn a 20-file selection into 20 sequential runs without any
 * processor knowing that batching exists.
 *
 * Derived from the existing `multiple` flag rather than added as a second field:
 * two flags encoding one fact is how they end up disagreeing.
 */
export function acceptsManyFiles(tool: ToolConfig): boolean {
  return tool.multiple === true;
}

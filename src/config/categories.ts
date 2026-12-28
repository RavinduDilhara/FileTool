import type { CategoryId } from "@/types/tool";
import type { IconName } from "@/types/icon";
import type { AccentName } from "@/types/accent";

export type CategoryConfig = {
  id: CategoryId;
  slug: string;
  icon: IconName;
  /** Resolved to Tailwind classes by `components/common/accent.ts`. */
  accent: AccentName;
};

export const categories: CategoryConfig[] = [
  // Hues follow the formats' own conventions where they have one: Acrobat red,
  // Word blue, Excel green. Recognition beats novelty.
  { id: "pdf", slug: "pdf-tools", icon: "FileText", accent: "rose" },
  { id: "word", slug: "word-tools", icon: "FileType", accent: "blue" },
  { id: "excel", slug: "excel-tools", icon: "Sheet", accent: "emerald" },
  { id: "csv", slug: "csv-tools", icon: "Table", accent: "amber" },
  { id: "image", slug: "image-tools", icon: "Image", accent: "violet" },
  { id: "text", slug: "text-tools", icon: "Code", accent: "cyan" },
  { id: "other", slug: "other-tools", icon: "Wrench", accent: "slate" },
];

export const categoriesBySlug = new Map(
  categories.map((category) => [category.slug, category]),
);

export function getCategory(slug: string): CategoryConfig | undefined {
  return categoriesBySlug.get(slug);
}

export function getCategoryById(id: CategoryId): CategoryConfig | undefined {
  return categories.find((category) => category.id === id);
}

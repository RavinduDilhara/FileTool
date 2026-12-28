/**
 * Icon names usable from the registry.
 *
 * Declared here rather than derived from the component map so `types/` doesn't
 * have to import from `components/` (which the layering forbids). The map in
 * `components/common/icon.tsx` is declared `Record<IconName, LucideIcon>`, so
 * adding a name here without wiring the icon is a compile error — the check
 * runs in the opposite direction, but it still runs.
 */
export type IconName =
  | "Braces"
  | "Code"
  | "Combine"
  | "FileImage"
  | "FileOutput"
  | "FileSignature"
  | "FileText"
  | "FileType"
  | "Image"
  | "Images"
  | "Minimize2"
  | "PenLine"
  | "Repeat"
  | "RotateCw"
  | "Scaling"
  | "Scissors"
  | "SquarePen"
  | "Sheet"
  | "Table"
  | "Trash2"
  | "Wrench";

import {
  Braces,
  Code,
  Combine,
  FileImage,
  FileOutput,
  FileSignature,
  FileText,
  FileType,
  Image as ImageIcon,
  Images,
  Minimize2,
  PenLine,
  Repeat,
  RotateCw,
  Scaling,
  Scissors,
  Sheet,
  SquarePen,
  Table,
  Trash2,
  Wrench,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";
import type { IconName } from "@/types/icon";

/**
 * Explicit icon map — NOT `import { icons } from "lucide-react"`.
 *
 * The barrel pulls in all ~1600 icons (≈700 kB) and defeats tree-shaking, which
 * lands on the homepage via ToolCard. Listing icons explicitly costs one line
 * per new icon and makes `ToolConfig.icon` a compile-time-checked union instead
 * of an arbitrary string.
 *
 * No "use client": these are plain SVG components, so tool cards stay server
 * rendered and ship no JavaScript.
 */
const iconMap: Record<IconName, LucideIcon> = {
  Braces,
  Code,
  Combine,
  FileImage,
  FileOutput,
  FileSignature,
  FileText,
  FileType,
  Image: ImageIcon,
  Images,
  Minimize2,
  PenLine,
  Repeat,
  RotateCw,
  Scaling,
  Scissors,
  Sheet,
  SquarePen,
  Table,
  Trash2,
  Wrench,
};

export function Icon({ name, ...props }: { name: IconName } & LucideProps) {
  const Component = iconMap[name];
  return <Component aria-hidden {...props} />;
}

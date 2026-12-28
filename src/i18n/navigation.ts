import { createNavigation } from "next-intl/navigation";
import { routing } from "@/i18n/routing";

/** Locale-aware Link/router. Always use these, never next/link directly. */
export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);

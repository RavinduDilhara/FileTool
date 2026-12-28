import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Layer 1 primitive: zero app knowledge, imports nothing from config/ or hooks. */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all duration-150 disabled:pointer-events-none disabled:opacity-50 active:translate-y-px",
  {
    variants: {
      variant: {
        /* The one gradient the app uses for "do the thing". Reserved for the
           primary action on a screen, so it keeps meaning something. */
        primary:
          "bg-gradient-to-r from-brand-600 to-fuchsia-600 text-white shadow-[0_6px_20px_-8px] shadow-brand-600/70 hover:from-brand-500 hover:to-fuchsia-500 hover:shadow-[0_10px_28px_-10px] hover:shadow-brand-600/80",
        secondary:
          "border border-slate-200 bg-white text-slate-800 shadow-sm hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700",
        ghost: "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
        danger:
          "bg-gradient-to-r from-rose-600 to-red-600 text-white shadow-[0_6px_20px_-8px] shadow-rose-600/70 hover:from-rose-500 hover:to-red-500",
      },
      size: {
        sm: "h-8 px-3",
        md: "h-10 px-4",
        lg: "h-12 px-6 text-base",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

import { cn } from "@/lib/utils";

type Props = {
  /** 0..1, or null for an indeterminate bar. */
  value: number | null;
  label: string;
  className?: string;
};

export function Progress({ value, label, className }: Props) {
  const percent = value === null ? null : Math.round(value * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      {...(percent !== null ? { "aria-valuenow": percent } : {})}
      className={cn(
        "h-2.5 w-full overflow-hidden rounded-full bg-slate-200/70",
        className,
      )}
    >
      <div
        className={cn(
          "h-full rounded-full bg-gradient-to-r from-brand-500 via-fuchsia-500 to-pink-500 transition-[width] duration-300 ease-out",
          percent === null && "w-1/3 animate-pulse",
        )}
        style={percent === null ? undefined : { width: `${percent}%` }}
      />
    </div>
  );
}

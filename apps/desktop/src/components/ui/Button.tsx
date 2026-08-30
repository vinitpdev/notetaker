import { cn } from "@/lib/utils";
import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const variants: Record<Variant, string> = {
  primary:
    "bg-accent text-[#1a1820] hover:bg-[#f0b894] shadow-sm disabled:opacity-50 font-semibold",
  secondary:
    "bg-surface border border-border-dark text-ink-bright hover:bg-surface-hover",
  ghost: "hover:bg-white/[0.06] text-[#c9c4ce]",
  danger: "bg-[#e85d5d] text-white hover:bg-[#f06a6a]",
};

export function Button({
  className,
  variant = "primary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-[10px] px-3.5 py-2 text-[13px] font-medium tracking-tight transition titlebar-no-drag disabled:cursor-not-allowed",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

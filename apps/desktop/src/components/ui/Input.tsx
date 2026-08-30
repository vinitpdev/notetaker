import { cn } from "@/lib/utils";
import type { InputHTMLAttributes } from "react";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "w-full rounded-[10px] border border-border-dark bg-surface px-3.5 py-2.5 text-[13px] text-ink-bright outline-none transition focus:border-accent/40 focus:ring-2 focus:ring-accent/20 placeholder:text-[#6e6874]",
        className,
      )}
      {...props}
    />
  );
}

import { useEffect } from "react";
import { Button } from "./ui/Button";

type Props = {
  open: boolean;
  title: string;
  message: string;
  extra?: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ConfirmDialog({
  open,
  title,
  message,
  extra,
  confirmLabel = "Delete",
  onCancel,
  onConfirm,
}: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4"
      onClick={onCancel}
    >
      <div
        className="floating-sheet w-full max-w-[420px] rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-[22px] font-semibold tracking-tight text-ink-bright">
          {title}
        </h2>
        <p className="mt-2 text-[14px] leading-relaxed text-[#c9c4ce]">{message}</p>
        {extra ? (
          <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">{extra}</p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

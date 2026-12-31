import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-solid text-on-solid hover:opacity-85 disabled:opacity-40",
  secondary: "bg-raised shadow-[0_0_0_1px_var(--line)] hover:bg-hover disabled:opacity-50",
  ghost: "text-soft hover:bg-hover hover:text-ink disabled:opacity-40",
  danger: "bg-danger text-white hover:opacity-85",
};

export function Button({
  variant = "secondary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg px-3.5 text-[13px] font-medium whitespace-nowrap transition",
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}

/** Icon-only button; `label` is both the tooltip and the accessible name. */
export function IconButton({
  label,
  className,
  active,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-soft transition hover:bg-hover hover:text-ink [&_svg]:size-[18px]",
        active && "bg-hover text-ink",
        className,
      )}
      {...props}
    />
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-lg bg-canvas px-3 text-[14px] shadow-[inset_0_0_0_1px_var(--line)] placeholder:text-faint",
        className,
      )}
      {...props}
    />
  );
}

export function Modal({
  title,
  onClose,
  children,
  className,
  bare,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  /** No header; the content brings its own. */
  bare?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className={cn(
        "rise m-auto mt-[12vh] max-h-[80vh] w-[min(94vw,480px)] overflow-hidden rounded-2xl bg-raised p-0 text-ink shadow-float backdrop:bg-black/30",
        className,
      )}
    >
      <div className="flex max-h-[80vh] flex-col">
        {!bare && (
          <header className="flex items-center justify-between px-5 pt-4 pb-2">
            <h2 className="text-[17px] font-semibold tracking-tight">{title}</h2>
            <IconButton label="Close" onClick={onClose} className="-mr-2">
              <X />
            </IconButton>
          </header>
        )}
        {children}
      </div>
    </dialog>
  );
}

export type MenuItem = {
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  danger?: boolean;
};

export function Menu({
  label,
  icon,
  items,
  className,
}: {
  label: string;
  icon: ReactNode;
  items: (MenuItem | false | null | undefined)[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div ref={ref} className={cn("relative", className)} onClick={(e) => e.stopPropagation()}>
      <IconButton
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        active={open}
        onClick={(e) => {
          e.preventDefault();
          setOpen(!open);
        }}
      >
        {icon}
      </IconButton>
      {open && (
        <div
          role="menu"
          className="rise absolute top-full right-0 z-30 mt-1 min-w-52 rounded-xl bg-raised p-1.5 shadow-float"
          onKeyDown={(e) => {
            const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
            all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
          }}
        >
          {items.map(
            (item) =>
              item && (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  className={cn(
                    "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] whitespace-nowrap hover:bg-hover [&_svg]:size-4",
                    item.danger ? "text-danger" : "[&_svg]:text-soft",
                  )}
                  onClick={(e) => {
                    e.preventDefault();
                    setOpen(false);
                    item.onSelect();
                  }}
                >
                  {item.icon}
                  {item.label}
                </button>
              ),
          )}
        </div>
      )}
    </div>
  );
}

const EMOJI =
  "🚀 🎯 🛠️ 💡 📝 📚 🎨 💻 📈 💼 🧾 💰 🏠 🪴 🍳 🏃 🧘 ❤️ 👨‍👩‍👧 🎓 ✈️ 🗺️ 🎬 🎵 📷 🧠 🔬 ⚙️ 🤝 📣 🛒 🎁 🌍 ☕ 🐾 ⭐".split(
    " ",
  );

export function EmojiPicker({
  value,
  fallback,
  onChange,
  className,
}: {
  value?: string | null;
  fallback: ReactNode;
  onChange: (emoji: string | null) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="Change icon"
        title="Change icon"
        onClick={() => setOpen(true)}
        className={cn("grid place-items-center rounded-xl transition hover:bg-hover", className)}
      >
        {value || fallback}
      </button>
      {open && (
        <Modal title="Choose an icon" onClose={() => setOpen(false)} className="w-[min(94vw,380px)]">
          <div className="grid grid-cols-8 gap-1 px-4 pb-2">
            {EMOJI.map((e) => (
              <button
                key={e}
                type="button"
                className={cn(
                  "grid aspect-square place-items-center rounded-lg text-xl hover:bg-hover",
                  value === e && "bg-hover",
                )}
                onClick={() => {
                  onChange(e);
                  setOpen(false);
                }}
              >
                {e}
              </button>
            ))}
          </div>
          <div className="px-4 pb-4">
            <Button
              variant="ghost"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              No icon
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="h-full overflow-y-auto">
      <div className={cn("mx-auto w-full max-w-[1040px] px-5 pt-8 pb-28 md:px-10 md:pt-12", className)}>
        {children}
      </div>
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex min-h-9 items-center justify-between gap-3">
      <h2 className="text-[17px] font-semibold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      <p className="text-[15px] font-medium">{title}</p>
      {children && <p className="mx-auto mt-1.5 max-w-[46ch] text-soft">{children}</p>}
      {action && <div className="mt-4 flex justify-center gap-2">{action}</div>}
    </div>
  );
}

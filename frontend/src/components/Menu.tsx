import { useEffect, useRef, useState, type ReactNode } from "react";

interface Props {
  label: string;
  className?: string;
  children: (close: () => void) => ReactNode;
}

/** "More" button with a small popover of secondary actions. Closes on outside click or Escape. */
export function Menu({ label, className, children }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={rootRef}>
      <button
        type="button"
        className={className}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {label} <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div className="menu-popover" role="menu">
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
}

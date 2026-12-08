/**
 * Bottom sheet with a grabber (phones) or a centred panel (from 1024 px), built on the native <dialog>: focus stays
 * inside, Escape closes, the page behind is inert. Tapping the dimmed area closes it too, and every size has a Close
 * button, so a screen reader on a phone can always leave. A sheet opened in place of another (sheet-swap.ts) shows at
 * once, without its entrance.
 */
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { takeSwap } from "./sheet-swap";

export function Sheet({
  open,
  onClose,
  title,
  sub,
  children,
  testId,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  sub?: ReactNode;
  children: ReactNode;
  testId?: string;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.toggleAttribute("data-swap", takeSwap());
      d.showModal();
      // A field marked data-autofocus takes the focus from the Close button the dialog gives it.
      d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    } else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="lt-sheet"
      aria-labelledby={titleId}
      data-testid={testId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open ? (
        <div
          className="lt-sheet-panel flex flex-col gap-4 rounded-sheet bg-surface-2 px-6 pb-6 pt-3"
          data-wide={wide || undefined}
        >
          <div className="flex justify-center lg:hidden" aria-hidden>
            <span className="h-1 w-10 rounded-pill bg-control" />
          </div>
          <div className="flex items-start justify-between gap-4 lg:pt-3">
            <div className="min-w-0">
              <h2 id={titleId} className="text-headline text-fg-1">
                {title}
              </h2>
              {sub ? <div className="mt-1 text-callout text-fg-2">{sub}</div> : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-pill bg-surface-3 text-fg-1 hover:brightness-125"
            >
              <Icon name="close" size={20} />
            </button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}

/** The checks-and-crosses list from the protect sheet and the review sheet. */
export function ProtectList({ yes, no, columns = false }: { yes: string[]; no: string[]; columns?: boolean }) {
  const item = (ok: boolean, text: string) => (
    <li key={text} className="flex items-start gap-3 text-callout text-fg-1">
      <span className={`mt-px shrink-0 ${ok ? "text-up" : "text-down"}`}>
        <Icon name={ok ? "done" : "close"} size={20} strokeWidth={2} />
      </span>
      <span>
        <span className="sr-only">{ok ? "We do: " : "We never: "}</span>
        {text}
      </span>
    </li>
  );
  if (columns) {
    return (
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        <ul className="flex flex-col gap-3">{yes.map((t) => item(true, t))}</ul>
        <ul className="flex flex-col gap-3">{no.map((t) => item(false, t))}</ul>
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-3">{[...yes.map((t) => item(true, t)), ...no.map((t) => item(false, t))]}</ul>
  );
}

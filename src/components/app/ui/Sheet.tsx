/**
 * Bottom sheet with a grabber (phones) or a centred panel (from 1024 px), built on the native <dialog>: focus stays
 * inside, Escape closes, the page behind is inert. Tapping the dimmed area closes it too, and every size has a Close
 * button, so a screen reader on a phone can always leave. A sheet opened in place of another (sheet-swap.ts) shows at
 * once, without its entrance. A `footer` (the sheet's main action) stays pinned to the bottom while the rest scrolls,
 * with a hairline above it only while there is more to scroll to.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  sub?: ReactNode;
  children: ReactNode;
  testId?: string;
  wide?: boolean;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [setPanel, moreBelow] = useMoreBelow(open && !!footer);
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
          ref={setPanel}
          className="lt-sheet-panel flex flex-col gap-4 rounded-sheet bg-surface-2 px-6 pb-6 pt-3"
          data-wide={wide || undefined}
        >
          <div className="flex justify-center lg:hidden" aria-hidden>
            <span className="h-1 w-10 rounded-pill bg-control" />
          </div>
          {/* The Close button centres on the title's line; its 44 px reach above and below the line. */}
          <div className="flex items-start justify-between gap-4 lg:pt-3">
            <div className="min-w-0">
              <h2 id={titleId} className="text-headline text-fg-1">
                {title}
              </h2>
              {sub ? <div className="mt-1 text-callout text-pretty text-fg-2">{sub}</div> : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-my-2.5 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-pill bg-surface-3 text-fg-1 hover:brightness-125 active:brightness-90"
            >
              <Icon name="close" size={20} />
            </button>
          </div>
          {children}
          {footer ? (
            <div
              className={`sticky -bottom-6 -mx-6 -mb-6 flex flex-col gap-2 border-t bg-surface-2 lt-sheet-foot px-6 pt-4 ${moreBelow ? "border-hairline" : "border-transparent"}`}
              data-testid="sheet-foot"
              data-more={moreBelow || undefined}
            >
              {footer}
            </div>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}

/** Whether a scrolling panel has more below what shows: checked on scroll and whenever it or its parts change size. */
function useMoreBelow(on: boolean) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [below, setBelow] = useState(false);
  useEffect(() => {
    if (!on || !el) return;
    const check = () => setBelow(el.scrollTop + el.clientHeight < el.scrollHeight - 1);
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const child of el.children) ro.observe(child);
    el.addEventListener("scroll", check, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", check);
    };
  }, [on, el]);
  return [setEl, below] as const;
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
  // Two columns from 480 px, each as wide as its words; one list below that.
  if (columns) {
    return (
      <div className="grid grid-cols-1 gap-y-3 min-[480px]:grid-cols-[auto_auto] min-[480px]:justify-start min-[480px]:gap-x-6">
        <ul className="flex flex-col gap-3">{yes.map((t) => item(true, t))}</ul>
        <ul className="flex flex-col gap-3">{no.map((t) => item(false, t))}</ul>
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-3">{[...yes.map((t) => item(true, t)), ...no.map((t) => item(false, t))]}</ul>
  );
}

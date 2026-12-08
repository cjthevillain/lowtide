/**
 * "/" goes to the page's address field: the landing's ask box and Check's token field (Check a wallet's field has the
 * focus as its sheet opens). The key focuses the field and selects its text, unless focus is already in a field, a
 * sheet or dialog is open, or Ctrl, Alt or the Command key is held. The field shows a small "/" at its right end while
 * it is empty and not focused, on devices with a fine pointer that can hover (details.css: the field's wrapper has
 * `lt-slash-field`).
 */
import { useEffect, type RefObject } from "react";

const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const OPEN_DIALOG = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]';

const shown = (el: Element) => el.getClientRects().length > 0;

/** True when "/" should go to a field: no field has focus, no dialog is open and no modifier is held. */
export function slashTakesFocus(e: KeyboardEvent): boolean {
  if (e.key !== "/" || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return false;
  const active = document.activeElement;
  if (active instanceof Element && active.closest(TYPING)) return false;
  return ![...document.querySelectorAll(OPEN_DIALOG)].some(
    (d) => shown(d) && getComputedStyle(d).visibility !== "hidden",
  );
}

export function useSlashFocus(field: RefObject<HTMLInputElement | null>): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const input = field.current;
      if (!input || input.disabled || !shown(input) || !slashTakesFocus(e)) return;
      e.preventDefault();
      input.focus();
      input.select();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [field]);
}

/** The key hint, inside the field's right end (its wrapper is `lt-slash-field`, with the input as a direct child). */
export function SlashHint({ className }: { className: string }) {
  return (
    <kbd aria-hidden className={`lt-slash ${className}`} data-testid="slash-hint">
      /
    </kbd>
  );
}

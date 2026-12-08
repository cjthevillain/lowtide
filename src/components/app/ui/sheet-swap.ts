/**
 * One sheet in place of another: "Paste an address instead" in the connect sheet, "Connect a wallet instead" in Check a
 * wallet, a wallet menu item that opens a sheet of its own. The open sheet closes at once and the next one opens
 * without its slide-in or fade (Sheet.tsx reads the flag), so it reads as one sheet changing its content.
 */
let swapping = false;

const OPEN = "dialog.lt-sheet[open]";

/** Whether a sheet is open now: an opener asks before its own sheet's code loads, as the open one may close meanwhile. */
export const sheetOpen = (): boolean => document.querySelector(OPEN) !== null;

/** Close every open sheet, so the sheet about to open takes its place. `wasOpen`: one was open when the tap came. */
export function closeSheetsForSwap(wasOpen = false): void {
  const open = document.querySelectorAll<HTMLDialogElement>(OPEN);
  swapping = wasOpen || open.length > 0;
  open.forEach((d) => d.close());
}

/** True once after closeSheetsForSwap replaced a sheet: the next sheet to open skips its entrance. */
export function takeSwap(): boolean {
  const s = swapping;
  swapping = false;
  return s;
}

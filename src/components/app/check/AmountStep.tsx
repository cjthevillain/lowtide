/**
 * Check before you buy: the amount step (keypad on phones, a field from 1024 px, quick amounts). Both are in the page
 * and CSS shows one, so the server's page is already the right one.
 */
import { ROUND_TRIP_MAX_USD } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatNumber, formatUsdWhole } from "@/lib/format";
import { buttonClass } from "../ui/primitives";

export const QUICK_AMOUNTS = [50, 100, 500, 1000];

/** Keep what the keypad builds a valid amount: digits, one dot, two decimals, at most 1,000,000. */
export function pressKey(cur: string, key: string): string {
  if (key === "back") return cur.slice(0, -1);
  if (key === ".") return cur.includes(".") ? cur : (cur || "0") + ".";
  const next = cur === "0" ? key : cur + key;
  const [, dec] = next.split(".");
  if (dec && dec.length > 2) return cur;
  return Number(next) > ROUND_TRIP_MAX_USD ? cur : next;
}

/** The typed amount with thousands commas, as the field shows it: "1000.5" -> "1,000.5"; "" stays "". */
export function groupedAmount(s: string): string {
  if (!s) return "";
  const [whole, dec] = s.split(".");
  const w = formatNumber(Number(whole || "0"));
  return dec !== undefined ? `${w}.${dec}` : w;
}

export function amountText(s: string): string {
  return `$${groupedAmount(s) || "0"}`;
}

export function AmountStep({
  amount,
  setAmount,
  onReview,
  busy,
}: {
  amount: string;
  setAmount: (s: string) => void;
  onReview: () => void;
  /** Quotes for this amount are on their way (a new amount, or the same one asked again): the button says so. */
  busy: boolean;
}) {
  const n = Number(amount);
  const valid = n > 0 && n <= ROUND_TRIP_MAX_USD;
  return (
    <div className="flex flex-col gap-6">
      <div className="hidden flex-col gap-2 lg:flex">
        <label htmlFor="usd" className="text-callout text-fg-2">
          You put in
        </label>
        {/* The keyboard ring goes round the "$" and the figure together, as one field. */}
        <div className="-mx-2 flex items-baseline rounded-tile px-2 text-display text-fg-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent">
          <span aria-hidden>$</span>
          <input
            id="usd"
            className="lt-amount w-full min-w-0 bg-transparent text-display text-fg-1 outline-none placeholder:text-fg-dim focus-visible:outline-none"
            inputMode="decimal"
            autoComplete="off"
            value={groupedAmount(amount)}
            placeholder="0"
            onChange={(e) => {
              const v = e.target.value.replace(/[^0-9.]/g, "");
              if (v === "" || /^\d{0,7}(\.\d{0,2})?$/.test(v)) setAmount(Number(v) > ROUND_TRIP_MAX_USD ? amount : v);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && valid) onReview();
            }}
          />
        </div>
      </div>
      <div className="flex flex-col items-center gap-1 pt-2 lg:hidden">
        <p className="text-callout text-fg-2" id="put-in">
          You put in
        </p>
        <p className="text-display text-fg-1" aria-live="polite" data-testid="amount">
          {amountText(amount)}
        </p>
      </div>
      <div className="grid grid-cols-4 gap-2" role="group" aria-label="Quick amounts">
        {QUICK_AMOUNTS.map((v) => {
          const on = n === v;
          return (
            <button
              key={v}
              type="button"
              aria-pressed={on}
              onClick={() => setAmount(String(v))}
              className={`min-h-chip rounded-pill text-callout font-semibold transition-colors ${on ? "bg-accent text-on-light" : "bg-surface-2 text-fg-1 hover:bg-surface-3"}`}
            >
              {formatUsdWhole(v)}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-3 lg:hidden" role="group" aria-label="Keypad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"].map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setAmount(pressKey(amount, k))}
            aria-label={k === "back" ? "Delete" : undefined}
            className="flex h-14 items-center justify-center rounded-tile text-[28px] text-fg-1 active:bg-surface-2"
          >
            {k === "back" ? (
              <Icon name="backspace" size={28} />
            ) : k === "." ? (
              <>
                <span aria-hidden>.</span>
                <span className="sr-only">Decimal point</span>
              </>
            ) : (
              k
            )}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        {/* "Check", as on the starting screen. While its quotes come in it says "Checking…" and stays put, so a second
            press of the same amount (fresh quotes beside the result already shown) visibly does something. */}
        <button
          type="button"
          onClick={onReview}
          disabled={!valid || busy}
          aria-busy={busy || undefined}
          className={buttonClass("primary", "control", "w-full")}
          data-testid="review"
        >
          {busy ? "Checking…" : "Check"}
        </button>
        <p className="text-center text-footnote text-fg-2">Quotes only. Nothing is bought or signed here.</p>
      </div>
    </div>
  );
}

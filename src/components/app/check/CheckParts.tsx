/**
 * Check before you buy: the token card and picker, the amount step (keypad on phones, a field on desktop, quick
 * amounts) and the round-trip result (buy, then sell straight back, both quoted now, if the price stays the same).
 */
import { useState } from "react";
import {
  NOT_AVAILABLE,
  ROUND_TRIP_ASSUMPTION_TEXT,
  SELLS_IN_FULL_LINE,
  isSolanaAddress,
  type Reason,
  type RoundTripCheck,
  type RoundTripRow,
  type TokenRef,
  type WalletReport,
} from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatLoss, formatPrice, formatUsd, formatUsdWhole, shortAddress } from "@/lib/format";
import { HeroValue } from "../ui/HeroValue";
import { Sheet } from "../ui/Sheet";
import { TokenLogo, buttonClass } from "../ui/primitives";

/** A token to check: from the wallet in view when we have it, else just its address. */
export type TokenChoice = { mint: string; token: Pick<TokenRef, "symbol" | "name" | "logoUrl"> | null; priceUsd: number | null };

export function tokenChoices(report: WalletReport | null): TokenChoice[] {
  if (!report) return [];
  return report.holdings.map((h) => ({ mint: h.token.mint, token: h.token, priceUsd: h.priceUsd.value }));
}

export const QUICK_AMOUNTS = [50, 100, 500, 1000];
export const MAX_USD = 1_000_000;

// ---------------------------------------------------------------- token card and picker

export function TokenCard({ choice, onOpen }: { choice: TokenChoice; onOpen: () => void }) {
  const t = choice.token;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-row w-full items-center gap-3 rounded-card bg-surface-1 px-4 py-3 text-left hover:bg-surface-2 lg:bg-surface-2 lg:hover:bg-surface-3"
      aria-haspopup="dialog"
      data-testid="token-card"
    >
      {t ? <TokenLogo token={t} size={40} /> : <span className="size-10 shrink-0 rounded-pill bg-surface-3" aria-hidden />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body font-medium text-fg-1">{t ? t.name : "Token"}</span>
        <span className="truncate text-callout text-fg-2">
          {t ? t.symbol : shortAddress(choice.mint)}
          {choice.priceUsd !== null ? ` · ${formatPrice(choice.priceUsd)}` : ""}
        </span>
      </span>
      <span className="sr-only">, change token</span>
      <Icon name="down" size={20} className="shrink-0 text-fg-2" />
    </button>
  );
}

export function TokenPickerSheet({
  open,
  onClose,
  choices,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  choices: TokenChoice[];
  onPick: (mint: string) => void;
}) {
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const mint = value.trim();
  const ok = isSolanaAddress(mint);
  return (
    <Sheet open={open} onClose={onClose} title="Pick a token" sub="Paste a token address, or pick one you hold." testId="token-picker">
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (ok) onPick(mint);
        }}
      >
        <label htmlFor="mint-field" className="text-footnote text-fg-2">
          Token address
        </label>
        <div className="flex gap-2">
          <input
            id="mint-field"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onBlur={() => setTouched(true)}
            autoComplete="off"
            spellCheck={false}
            placeholder="Token address"
            aria-invalid={touched && !!mint && !ok}
            aria-describedby="mint-error"
            className={`min-h-chip min-w-0 flex-1 rounded-pill border bg-surface-1 px-4 text-callout text-fg-1 placeholder:text-fg-3 ${touched && mint && !ok ? "border-down" : "border-control"}`}
          />
          <button type="submit" className={buttonClass("primary", "chip")} disabled={!ok}>
            Check
          </button>
        </div>
        <p id="mint-error" className="min-h-4 text-footnote text-down">
          {touched && mint && !ok ? "That is not a token address. Check it and paste again." : ""}
        </p>
      </form>
      {choices.length ? (
        <ul className="-mx-2 flex max-h-[45dvh] flex-col overflow-y-auto">
          {choices.map((c) => (
            <li key={c.mint}>
              <button
                type="button"
                onClick={() => onPick(c.mint)}
                className="flex min-h-14 w-full items-center gap-3 rounded-tile px-2 text-left hover:bg-surface-3"
              >
                {c.token ? <TokenLogo token={c.token} size={32} /> : null}
                <span className="min-w-0 flex-1 truncate text-callout font-medium text-fg-1">{c.token?.name ?? shortAddress(c.mint)}</span>
                <span className="text-callout text-fg-2">{c.token?.symbol}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Sheet>
  );
}

// ---------------------------------------------------------------- amount

/** Keep what the keypad builds a valid amount: digits, one dot, two decimals, at most 1,000,000. */
export function pressKey(cur: string, key: string): string {
  if (key === "back") return cur.slice(0, -1);
  if (key === ".") return cur.includes(".") ? cur : (cur || "0") + ".";
  const next = cur === "0" ? key : cur + key;
  const [, dec] = next.split(".");
  if (dec && dec.length > 2) return cur;
  return Number(next) > MAX_USD ? cur : next;
}

export function amountText(s: string): string {
  if (!s) return "$0";
  const [whole, dec] = s.split(".");
  const w = Number(whole || "0").toLocaleString("en-US");
  return dec !== undefined ? `$${w}.${dec}` : `$${w}`;
}

export function AmountStep({
  amount,
  setAmount,
  desktop,
  onReview,
  busy,
}: {
  amount: string;
  setAmount: (s: string) => void;
  desktop: boolean;
  onReview: () => void;
  busy: boolean;
}) {
  const n = Number(amount);
  const valid = n > 0 && n <= MAX_USD;
  return (
    <div className="flex flex-col gap-6">
      {desktop ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="usd" className="text-callout text-fg-2">
            You put in
          </label>
          <div className="flex items-baseline text-display text-fg-1">
            <span aria-hidden>$</span>
            <input
              id="usd"
              className="lt-amount w-full min-w-0 bg-transparent text-display text-fg-1 outline-none placeholder:text-fg-dim focus-visible:outline-none"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              placeholder="0"
              onChange={(e) => {
                const v = e.target.value.replace(/[^0-9.]/g, "");
                if (v === "" || /^\d{0,7}(\.\d{0,2})?$/.test(v)) setAmount(Number(v) > MAX_USD ? amount : v);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && valid) onReview();
              }}
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1 pt-2">
          <p className="text-callout text-fg-2" id="put-in">
            You put in
          </p>
          <p className="text-display text-fg-1" aria-live="polite" data-testid="amount">
            {amountText(amount)}
          </p>
        </div>
      )}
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
      {desktop ? null : (
        <div className="grid grid-cols-3" role="group" aria-label="Keypad">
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
      )}
      <div className="flex flex-col gap-3">
        <button type="button" onClick={onReview} disabled={!valid || busy} className={buttonClass("primary", "control", "w-full")} data-testid="review">
          Review
        </button>
        <p className="text-center text-footnote text-fg-2">Quotes only. Nothing is bought or signed here.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- result

const backTone = (row: RoundTripRow) => {
  const p = row.comesBackPct.value;
  if (p === null) return "text-fg-2";
  return p >= SELLS_IN_FULL_LINE ? "text-up" : p > 0 ? "text-warn" : "text-down";
};
const pctText = (v: number | null) => (v === null ? NOT_AVAILABLE : `${(Math.floor(v * 10) / 10).toFixed(1)}%`);

export function RoundTripResult({ check }: { check: RoundTripCheck }) {
  const row = check.rows.find((r) => r.putInUsd === check.selectedUsd) ?? check.rows[0]!;
  const back = row.backOutUsd.value;
  const lost = back === null ? null : row.putInUsd - back;
  return (
    <div className="flex flex-col gap-6" data-testid="round-trip">
      <section aria-labelledby="rt-h" className="flex flex-col gap-2 px-2 lg:px-0">
        <h2 id="rt-h" className="flex flex-wrap items-center gap-1 text-callout text-fg-2">
          Put in {formatUsdWhole(row.putInUsd)}
          <Icon name="arrow" size={16} />
          you could get back out right now
        </h2>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <HeroValue value={back} />
          <p className="text-callout text-fg-2 lg:text-right">
            {lost !== null ? <span className={`font-medium ${lost >= 0 ? "text-down" : "text-up"}`}>{formatLoss(lost)}</span> : null}
            {lost !== null ? " · " : null}
            {pctText(row.comesBackPct.value)} comes back
          </p>
        </div>
        <p className="text-footnote text-fg-2">Buy, then sell straight back, {ROUND_TRIP_ASSUMPTION_TEXT}.</p>
        <RowNote row={row} />
      </section>
      <table className="w-full rounded-card bg-surface-1 text-callout lg:bg-transparent" data-testid="round-trip-table">
        <caption className="sr-only">Round trip by amount, {ROUND_TRIP_ASSUMPTION_TEXT}</caption>
        <thead>
          <tr className="h-14 text-left text-callout text-fg-2 lg:h-10 lg:border-b lg:border-hairline lg:text-footnote">
            <th scope="col" className="pl-6 font-regular lg:pl-0">
              Put in
            </th>
            <th scope="col" className="text-right font-regular">
              Back out now
            </th>
            <th scope="col" className="pr-6 text-right font-regular lg:pr-0">
              Comes back
            </th>
          </tr>
        </thead>
        <tbody>
          {check.rows.map((r) => {
            const on = r === row;
            return (
              <tr
                key={r.putInUsd}
                className={`h-14 lg:h-11 lg:border-b lg:border-hairline lg:last:border-b-0 ${on ? "bg-surface-2" : ""}`}
                aria-current={on ? "true" : undefined}
              >
                <th scope="row" className={`rounded-l-tile pl-6 text-left lg:pl-3 ${on ? "font-semibold text-fg-1" : "font-regular text-fg-2"}`}>
                  {formatUsdWhole(r.putInUsd)}
                </th>
                <td className="text-right font-semibold text-fg-1">{r.backOutUsd.value === null ? NOT_AVAILABLE : formatUsd(r.backOutUsd.value)}</td>
                <td className={`rounded-r-tile pr-6 text-right lg:pr-3 ${backTone(r)} ${on ? "font-semibold" : ""}`}>{pctText(r.comesBackPct.value)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Reasons reasons={check.reasons} />
    </div>
  );
}

/** Why a row has no number: no route to buy, no route back, or a failed quote (never shown as 0). */
function RowNote({ row }: { row: RoundTripRow }) {
  let text: string | null = null;
  if (row.buy.kind === "no_route") text = "No route to buy this token right now.";
  else if (row.sell.kind === "no_route") text = "You could buy it, but no route sells it back right now.";
  else if (row.buy.kind === "error" || row.sell.kind === "error") text = "A quote failed just now, so this is not known. This is not the same as no buyers.";
  if (!text) return null;
  return (
    <p className="flex items-start gap-2 text-callout text-fg-2" data-testid="row-note">
      <Icon name="info" size={18} className="mt-px shrink-0" />
      {text}
    </p>
  );
}

const DOT: Record<Reason["tone"], string> = { good: "bg-up", warn: "bg-warn", bad: "bg-down", neutral: "bg-fg-3" };

function Reasons({ reasons }: { reasons: Reason[] }) {
  if (!reasons.length) return null;
  return (
    <section aria-labelledby="rt-wws" className="flex flex-col gap-2">
      <h2 id="rt-wws" className="flex min-h-chip items-center px-2 text-headline text-fg-1 lg:px-0">
        What we see
      </h2>
      <ul className="rounded-card bg-surface-1 px-4 lg:bg-transparent lg:px-0">
        {reasons.map((r, i) => (
          <li
            key={`${r.code}-${i}`}
            className={`flex min-h-14 items-center gap-4 py-3 text-callout text-fg-1 lg:min-h-11 ${i ? "border-t border-hairline" : ""}`}
          >
            <span aria-hidden className={`size-2 shrink-0 rounded-pill ${DOT[r.tone]}`} />
            {r.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Check before you buy: the token card and picker, the amount step (keypad on phones, a field on desktop, quick
 * amounts) and the round-trip result (buy, then sell straight back, both quoted now, if the price stays the same).
 */
import { useState } from "react";
import {
  IDLE_POOL_LABEL,
  NOT_AVAILABLE,
  NOT_TRADABLE_WORDS,
  ROUND_TRIP_ASSUMPTION_TEXT,
  SELLS_IN_FULL_LINE,
  isSolanaAddress,
  type Reason,
  type RoundTripCheck,
  type RoundTripRow,
  type TokenInfo,
  type TokenRef,
  type WalletReport,
} from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { Icon } from "@/components/Icon";
import {
  formatComesBackPct,
  formatLoss,
  formatPctChange,
  formatPrice,
  formatUsd,
  formatUsdCompact,
  formatUsdWhole,
  formatUtc,
  shortAddress,
} from "@/lib/format";
import { HeroValue } from "../ui/HeroValue";
import { Sheet } from "../ui/Sheet";
import { TokenLogo, buttonClass } from "../ui/primitives";
import { poolFigure } from "../data/insights";

/** A token to check: from the wallet in view when we have it, or from its token info, else just its address. */
export type TokenChoice = {
  mint: string;
  token: Pick<TokenRef, "symbol" | "name" | "logoUrl"> | null;
  priceUsd: number | null;
  /** CoinGecko's 24h change, when the token info is here. */
  change24hPct?: number | null;
};

/** The choice for a token from its token info (a pasted address). */
export function choiceFromInfo(info: TokenInfo): TokenChoice {
  return {
    mint: info.token.mint,
    token: info.token,
    priceUsd: info.price.usd.value,
    change24hPct: info.price.change24hPct.value,
  };
}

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
      {t ? (
        <TokenLogo token={t} size={40} />
      ) : (
        <span className="size-10 shrink-0 rounded-pill bg-surface-3" aria-hidden />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body font-medium text-fg-1">{t ? t.name : "Token"}</span>
        <span className="truncate text-callout text-fg-2">
          {t ? t.symbol : shortAddress(choice.mint)}
          {choice.priceUsd !== null
            ? ` · ${formatPrice(choice.priceUsd)}`
            : t && choice.change24hPct !== undefined
              ? ` · Price ${NOT_AVAILABLE}`
              : ""}
          {choice.change24hPct !== undefined && choice.change24hPct !== null ? (
            <span className={choice.change24hPct >= 0 ? "text-up" : "text-down"}>
              {" "}
              {formatPctChange(choice.change24hPct)} in 24h
            </span>
          ) : null}
        </span>
      </span>
      <span className="sr-only">, change token</span>
      <Icon name="down" size={20} className="shrink-0 text-fg-2" />
    </button>
  );
}

/** The words under the address field when what is there is not an address (shown after Check or Enter only). */
export const NOT_AN_ADDRESS = "That isn’t a Solana address. It should be 32 to 44 letters and numbers, with no spaces.";
/** The same place, for a link whose token address is not one (/check?mint=…). */
export const LINK_NOT_AN_ADDRESS = "That is not a Solana address. Check it and paste again.";
const MINT_HINT = "The token’s address on Solana, also called its mint. Press Enter or Check.";
/** While the token is looked up (its token info: name, CoinGecko price and pools; no quotes yet). */
export const CHECKING_WORDS = "Getting the token’s name, price and pools…";

// The Check button: secondary while the field is empty, primary once it has text, pressed (and not tappable) while
// the address is checked. 56 high, 96 wide (124 for "Checking…").
const CHECK_BTN =
  "inline-flex h-14 shrink-0 select-none items-center justify-center rounded-pill text-body font-semibold transition-[background-color,filter,transform] duration-150";
const CHECK_BTN_SECONDARY = "w-24 bg-surface-3 text-fg-1 hover:brightness-125 active:scale-[0.985]";
const CHECK_BTN_PRIMARY = "w-24 bg-fg-1 text-on-light hover:brightness-95 active:scale-[0.985] active:bg-pressed";
const CHECK_BTN_BUSY = "w-[124px] cursor-default bg-pressed text-on-light";

/** "3gZmTY…1z3q6": the first and last six characters. */
const short6 = (a: string) => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-6)}` : a);

/**
 * The address field and Check. Check or Enter always submits: a valid address is checked, anything
 * else gets the error, which goes once the field is edited. While a pasted address is checked it says so. A token whose
 * name and price are already here (one the wallet in view holds, or one checked before in this tab) shows them in a row
 * before and during the check; for any other the page shows them once the check returns.
 *
 * In the sheet the label and hint show; on Check's starting screen (`compact`) they are for screen readers only, and
 * the error shows when there is one.
 */
export function MintForm({
  onPick,
  checking = null,
  known = () => null,
  idPrefix = "mint",
  compact = false,
  invalid = null,
}: {
  /** A pasted address was submitted. */
  onPick: (mint: string) => void;
  /** The pasted address being checked now, if any. */
  checking?: string | null;
  /** The token's name and price when they are already here, with no new call. */
  known?: (mint: string) => TokenChoice | null;
  idPrefix?: string;
  compact?: boolean;
  /** Text from the link that is not an address: shown in the field with the error until it is edited. */
  invalid?: string | null;
}) {
  const [value, setValue] = useState(invalid ?? "");
  const [touched, setTouched] = useState(Boolean(invalid));
  const [fromLink, setFromLink] = useState(Boolean(invalid));
  const mint = value.trim();
  const ok = isSolanaAddress(mint);
  const busy = checking !== null && checking === mint;
  const error = touched && !ok;
  const found = ok ? known(mint) : null;
  const ring = busy
    ? "border-control"
    : error
      ? "border-down ring-1 ring-inset ring-down"
      : "border-control focus:border-accent focus:ring-1 focus:ring-inset focus:ring-accent";
  const fieldId = `${idPrefix}-field`;
  const errorId = idPrefix === "mint" ? "mint-error" : `${idPrefix}-error`;
  return (
    <form
      className="flex flex-col gap-2"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        setTouched(true);
        if (ok) onPick(mint);
      }}
    >
      <label htmlFor={fieldId} className={compact ? "sr-only" : "text-footnote text-fg-2"}>
        Token address
      </label>
      <div className="flex items-center gap-2">
        <input
          id={fieldId}
          value={busy ? short6(mint) : value}
          readOnly={busy}
          onChange={(e) => {
            setValue(e.target.value);
            // The error goes as soon as the address is edited; it comes back only on the next Check or Enter.
            setTouched(false);
            setFromLink(false);
          }}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="Paste a token address"
          aria-invalid={error}
          aria-describedby={errorId}
          className={`h-14 min-w-0 flex-1 rounded-[16px] border bg-surface-1 px-4 text-body text-fg-1 outline-none placeholder:text-fg-3 focus-visible:outline-none ${compact ? "lg:bg-surface-2" : ""} ${ring}`}
          data-testid="mint-field"
        />
        <button
          type="submit"
          aria-disabled={busy || undefined}
          className={`${CHECK_BTN} ${busy ? CHECK_BTN_BUSY : mint ? CHECK_BTN_PRIMARY : CHECK_BTN_SECONDARY}`}
          data-testid="mint-check"
          data-state={busy ? "checking" : mint ? "primary" : "secondary"}
        >
          {busy ? "Checking…" : "Check"}
        </button>
      </div>
      {found && !error ? <FoundRow choice={found} tag={!busy} /> : null}
      {busy ? (
        <p
          className="flex items-center gap-2 text-footnote leading-[18px] text-fg-2"
          role="status"
          data-testid="mint-checking"
        >
          <svg width={14} height={14} viewBox="0 0 24 24" fill="none" aria-hidden className="lt-spinner shrink-0">
            <circle cx="12" cy="12" r="9" stroke="var(--color-hairline)" strokeWidth="3" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="var(--color-accent)" strokeWidth="3" strokeLinecap="round" />
          </svg>
          {CHECKING_WORDS}
        </p>
      ) : null}
      <p
        id={errorId}
        aria-live="polite"
        className={`text-footnote leading-[18px] ${error ? "text-down" : "text-fg-2"} ${busy || found || (compact && !error) ? "sr-only" : ""}`}
        data-testid="mint-help"
      >
        {error ? (fromLink ? LINK_NOT_AN_ADDRESS : NOT_AN_ADDRESS) : MINT_HINT}
      </p>
    </form>
  );
}

/** Pick a token: the address field (MintForm), or one you hold from the list. */
export function TokenPickerSheet({
  open,
  onClose,
  choices,
  onPick,
  checking = null,
  known = () => null,
}: {
  open: boolean;
  onClose: () => void;
  choices: TokenChoice[];
  /** A token picked: `field` when its address was pasted and submitted, `list` when picked from the list. */
  onPick: (mint: string, via: "field" | "list") => void;
  /** The pasted address being checked now, if any. */
  checking?: string | null;
  /** The token's name and price when they are already here, with no new call. */
  known?: (mint: string) => TokenChoice | null;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Pick a token"
      sub="Paste a token address, or pick one you hold."
      testId="token-picker"
    >
      <MintForm onPick={(m) => onPick(m, "field")} checking={checking} known={known} />
      {choices.length ? (
        <ul className="-mx-2 flex max-h-[45dvh] flex-col overflow-y-auto">
          {choices.map((c) => (
            <li key={c.mint}>
              <button
                type="button"
                onClick={() => onPick(c.mint, "list")}
                className="flex min-h-14 w-full items-center gap-3 rounded-tile px-2 text-left hover:bg-surface-3"
              >
                {c.token ? <TokenLogo token={c.token} size={32} /> : null}
                <span className="min-w-0 flex-1 truncate text-callout font-medium text-fg-1">
                  {c.token?.name ?? shortAddress(c.mint)}
                </span>
                <span className="text-callout text-fg-2">{c.token?.symbol}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Sheet>
  );
}

/** "Delia · DELIA, Price $0.00006116 · CoinGecko", from what is already here; "Found" until the check starts. */
function FoundRow({ choice, tag }: { choice: TokenChoice; tag: boolean }) {
  const t = choice.token;
  if (!t) return null;
  return (
    <div className="flex items-center gap-3 rounded-[16px] bg-surface-1 px-3.5 py-3" data-testid="mint-found">
      <TokenLogo token={t} size={32} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-callout font-medium text-fg-1">
          {t.name} · {t.symbol}
        </span>
        <span className="truncate text-footnote text-fg-2">
          Price {choice.priceUsd === null ? NOT_AVAILABLE : formatPrice(choice.priceUsd)} · CoinGecko
        </span>
      </span>
      {tag ? <span className="shrink-0 text-footnote font-medium text-up">Found</span> : null}
    </div>
  );
}

// ---------------------------------------------------------------- token info (before any quote)

const DOT: Record<Reason["tone"], string> = { good: "bg-up", warn: "bg-warn", bad: "bg-down", neutral: "bg-fg-3" };

function poolCountText(info: TokenInfo): string {
  const n = info.pools.count.value;
  if (n === null) return NOT_AVAILABLE;
  return info.pools.countCapped ? `${n}+` : String(n);
}

const usdOrNot = (v: number | null) => (v === null ? NOT_AVAILABLE : formatUsdCompact(v));

/**
 * An idle pool's figure: what a sale could reach in it, never more than the token's liquidity (the same cap, and the
 * same figure, as the wallet's line and the token page's Pool size tile).
 */
function idleFigure(reserve: number | null, liquidity: number | null): string {
  const v = reserve !== null && liquidity !== null ? Math.min(reserve, liquidity) : (reserve ?? liquidity);
  return v === null ? NOT_AVAILABLE : poolFigure(v);
}

/**
 * What CoinGecko says about a pasted token before any quote: its pools, liquidity and 24h volume, the largest pools,
 * and "What we see" (a lookalike, a transfer fee, a young pool...). Unknown values say "Not available", never 0.
 */
export function TokenInfoCard({ info }: { info: TokenInfo }) {
  const stats: [string, string][] = [
    ["Pools", poolCountText(info)],
    ["Liquidity", usdOrNot(info.pools.totalReserveUsd.value)],
    ["24h volume", usdOrNot(info.pools.volume24hUsd.value)],
  ];
  return (
    <section
      aria-labelledby="ti-h"
      className="flex flex-col gap-3 rounded-card bg-surface-1 p-4 lg:bg-surface-2"
      data-testid="token-info"
    >
      <h2 id="ti-h" className="text-callout font-medium text-fg-1">
        About this token
      </h2>
      <dl className="grid grid-cols-3 gap-2">
        {stats.map(([k, v]) => (
          <div key={k} className="flex min-w-0 flex-col gap-1 rounded-tile bg-surface-2 px-3 py-2 lg:bg-surface-3">
            <dt className="text-footnote text-fg-2">{k}</dt>
            <dd className={v === NOT_AVAILABLE ? "text-footnote text-fg-2" : "text-body font-semibold text-fg-1"}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
      {info.pools.top.length ? (
        <details className="group" data-testid="top-pools">
          <summary className="flex min-h-chip cursor-pointer list-none items-center justify-between gap-3 text-callout text-fg-2 hover:text-fg-1 [&::-webkit-details-marker]:hidden">
            <span>
              {info.pools.top.length === 1 ? "The largest pool" : `The ${info.pools.top.length} largest pools`}
            </span>
            <Icon name="down" size={18} className="shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <ul>
            {info.pools.top.map((p) => (
              <li
                key={p.address}
                className="flex min-h-11 items-center justify-between gap-3 border-t border-hairline py-2"
                data-idle={p.idle || undefined}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-callout font-medium text-fg-1">{p.name}</span>
                  {p.idle ? (
                    // A pool that claims money but did not trade: say so next to its DEX.
                    <span className="truncate text-footnote text-fg-2" data-testid="pool-idle">
                      {p.dex ? `${p.dex} · ` : null}
                      <span className="text-warn">{IDLE_POOL_LABEL}</span>
                    </span>
                  ) : p.dex ? (
                    <span className="truncate text-footnote text-fg-2">{p.dex}</span>
                  ) : null}
                </span>
                <span className="shrink-0 text-right text-callout text-fg-1" data-testid="pool-figure">
                  {p.idle
                    ? idleFigure(p.reserveUsd.value, info.pools.totalReserveUsd.value)
                    : usdOrNot(p.reserveUsd.value)}
                </span>
              </li>
            ))}
          </ul>
          {/* CoinGecko's pool reserve counts both tokens in the pool; the Liquidity tile counts this token's side only. */}
          <p className="border-t border-hairline pt-2 text-footnote text-fg-2" data-testid="pool-size-note">
            A pool’s size counts both of its tokens, so it can be more than the liquidity above.
          </p>
        </details>
      ) : null}
      {info.reasons.length ? (
        <ul data-testid="token-info-reasons">
          {info.reasons.map((r, i) => (
            <li
              key={`${r.code}-${i}`}
              className={`flex min-h-11 items-center gap-3 py-2 text-callout text-fg-1 ${i ? "border-t border-hairline" : ""}`}
            >
              <span aria-hidden className={`size-2 shrink-0 rounded-pill ${DOT[r.tone]}`} />
              {r.text}
            </li>
          ))}
        </ul>
      ) : null}
      <Attribution quotes={false} note={`Price and pools as of ${formatUtc(info.at)}`} />
    </section>
  );
}

/** The token info while it loads: the shape of the card, nothing that looks like a number. */
export function TokenInfoSkeleton() {
  return (
    <div
      className="flex flex-col gap-3 rounded-card bg-surface-1 p-4 lg:bg-surface-2"
      aria-busy="true"
      data-testid="token-info-loading"
    >
      <p className="sr-only" role="status">
        Getting the token’s price and pools
      </p>
      <span className="lt-skeleton block h-5 w-32 rounded-tile" />
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <span key={i} className="lt-skeleton block h-14 rounded-tile" />
        ))}
      </div>
    </div>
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
        <button
          type="button"
          onClick={onReview}
          disabled={!valid || busy}
          className={buttonClass("primary", "control", "w-full")}
          data-testid="review"
        >
          Review
        </button>
        <p className="text-center text-footnote text-fg-2">Quotes only. Nothing is bought or signed here.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- result

/** The colour of what comes back: the same mapping wherever a check result is shown (result, Recently checked). */
export const backToneOf = (p: number | null) =>
  p === null ? "text-fg-2" : p >= SELLS_IN_FULL_LINE ? "text-up" : p > 0 ? "text-warn" : "text-down";
const backTone = (row: RoundTripRow) => backToneOf(row.comesBackPct.value);
const pctText = (v: number | null) => (v === null ? NOT_AVAILABLE : formatComesBackPct(v));

export function RoundTripResult({ check }: { check: RoundTripCheck }) {
  const row = check.rows.find((r) => r.putInUsd === check.selectedUsd) ?? check.rows[0]!;
  const back = row.backOutUsd.value;
  const lost = back === null ? null : row.putInUsd - back;
  return (
    <div className="flex flex-col gap-6" data-testid="round-trip">
      <section aria-labelledby="rt-h" className="flex flex-col gap-2 px-2 lg:px-0">
        <h2 id="rt-h" className="text-callout text-fg-2">
          Put in {formatUsdWhole(row.putInUsd)} → you could get back out right now
        </h2>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <HeroValue value={back} countKey={`check:${check.token.mint}:${row.putInUsd}`} />
          <p className="text-callout text-fg-2 lg:text-right">
            {lost !== null ? (
              <span className={`font-medium ${lost >= 0 ? "text-down" : "text-up"}`}>{formatLoss(lost)}</span>
            ) : null}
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
                <th
                  scope="row"
                  className={`rounded-l-tile pl-6 text-left lg:pl-3 ${on ? "font-semibold text-fg-1" : "font-regular text-fg-2"}`}
                >
                  {formatUsdWhole(r.putInUsd)}
                </th>
                <td className="text-right font-semibold text-fg-1">
                  {r.backOutUsd.value === null ? NOT_AVAILABLE : formatUsd(r.backOutUsd.value)}
                </td>
                <td className={`rounded-r-tile pr-6 text-right lg:pr-3 ${backTone(r)} ${on ? "font-semibold" : ""}`}>
                  {pctText(r.comesBackPct.value)}
                </td>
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
  const notTradable = (q: RoundTripRow["buy"]) => q.kind === "no_route" && q.noRouteReason === "not_tradable";
  if (notTradable(row.buy) || notTradable(row.sell)) text = NOT_TRADABLE_WORDS.row;
  else if (row.buy.kind === "no_route") text = "No route to buy this token right now.";
  else if (row.sell.kind === "no_route") text = "You could buy it, but no route sells it back right now.";
  else if (row.buy.kind === "error" || row.sell.kind === "error")
    text = "A quote failed just now, so this is not known. This is not the same as no buyers.";
  if (!text) return null;
  return (
    <p className="flex items-start gap-2 text-callout text-fg-2" data-testid="row-note">
      <Icon name="info" size={18} className="mt-px shrink-0" />
      {text}
    </p>
  );
}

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

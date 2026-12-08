/**
 * Check before you buy: the token card, the address field with Check, and the picker sheet.
 */
import { useEffect, useRef, useState } from "react";
import { NOT_AVAILABLE } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatPctChange, formatPrice, shortAddress } from "@/lib/format";
import { Sheet } from "../ui/Sheet";
import { ADDRESS_INVALID, addressFrom } from "../ui/address-field";
import { TokenLogo } from "../ui/primitives";
import { SlashHint, useSlashFocus } from "@/components/SlashKey";
import type { TokenChoice } from "./token-choice";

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
        <span className="truncate text-body font-regular text-fg-1">{t ? t.name : "Token"}</span>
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
 * The address field and Check. Check or Enter always submits: a valid address (or an explorer link to one) is checked, anything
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
  const field = useRef<HTMLInputElement>(null);
  useSlashFocus(field);
  // Text typed or pasted before the page's script has loaded (a slow phone) is taken up when the page comes alive,
  // instead of being wiped. Like any edit, it drops the link's error.
  const drawn = useRef(invalid ?? "");
  useEffect(() => {
    const early = field.current?.value ?? "";
    if (!early || early === drawn.current) return;
    setValue(early);
    setTouched(false);
    setFromLink(false);
  }, []);
  const text = value.trim();
  const picked = addressFrom(value, "token");
  const ok = picked !== null;
  const mint = picked ?? text;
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
        <span className="lt-slash-field relative flex min-w-0 flex-1">
          <input
            ref={field}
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
            aria-keyshortcuts="/"
            className={`h-14 min-w-0 flex-1 rounded-tile border bg-surface-1 px-4 text-body text-fg-1 outline-none placeholder:text-fg-3 focus-visible:outline-none ${compact ? "lg:bg-surface-2" : ""} ${ring}`}
            data-testid="mint-field"
          />
          <SlashHint className="border-hairline text-fg-3" />
        </span>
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
        {error ? (fromLink ? ADDRESS_INVALID : NOT_AN_ADDRESS) : MINT_HINT}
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
                <span className="min-w-0 flex-1 truncate text-callout font-regular text-fg-1">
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
    <div className="flex items-center gap-3 rounded-tile bg-surface-1 px-3.5 py-3" data-testid="mint-found">
      <TokenLogo token={t} size={32} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-callout font-regular text-fg-1">
          {t.name} · {t.symbol}
        </span>
        <span className="truncate text-footnote text-fg-2">
          Price {choice.priceUsd === null ? NOT_AVAILABLE : formatPrice(choice.priceUsd)} · CoinGecko
        </span>
      </span>
      {tag ? <span className="shrink-0 text-footnote font-regular text-up">Found</span> : null}
    </div>
  );
}

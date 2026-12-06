/**
 * The credit as the landing design sets it: one line, "Powered by CoinGecko API · Sell quotes: Jupiter", with an
 * optional lead ("Read-only. Nothing stored.") and tail ("Balances: Solana"). The wording and link come from the
 * shared Attribution component, so every screen credits CoinGecko the same way.
 */
import type { ReactNode } from "react";
import { COINGECKO_API_URL } from "@/contracts/client";
import { CREDIT_TEXT } from "@/components/Attribution";

const PROVIDER = "CoinGecko API";
const LEAD = CREDIT_TEXT.slice(0, CREDIT_TEXT.length - PROVIDER.length);

export function Credit({
  quotes = true,
  balances = false,
  quotesLabel = "Sell quotes: Jupiter",
}: {
  quotes?: boolean;
  balances?: boolean;
  quotesLabel?: string;
}) {
  return (
    <span data-testid="attribution">
      {LEAD}
      <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer">
        {PROVIDER}
      </a>
      {quotes ? ` · ${quotesLabel}` : null}
      {balances ? " · Balances: Solana" : null}
    </span>
  );
}

/** A caption line with the credit at its end: "<children> · Powered by CoinGecko API · Sell quotes: Jupiter". */
export function SourceLine({
  children,
  className = "lt-src",
  balances = false,
}: {
  children?: ReactNode;
  className?: string;
  balances?: boolean;
}) {
  return (
    <p className={className}>
      {children ? <>{children} · </> : null}
      <Credit balances={balances} />
    </p>
  );
}

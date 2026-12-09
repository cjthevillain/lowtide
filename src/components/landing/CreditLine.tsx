/**
 * The credit as the landing design sets it: one line, "Powered by CoinGecko API · Sell quotes: Jupiter", with an
 * optional lead ("Read-only. Nothing stored.") and tail ("Balances: Solana"). The wording and link come from the
 * shared Attribution component, so every screen credits CoinGecko the same way.
 */
import { Fragment, type ReactNode } from "react";
import { COINGECKO_API_URL } from "@/contracts/client";
import { CREDIT_TEXT } from "@/components/Attribution";
import { DotLine } from "@/components/DotLine";

const PROVIDER = "CoinGecko API";
const LEAD = CREDIT_TEXT.slice(0, CREDIT_TEXT.length - PROVIDER.length);

function Provider() {
  return (
    <>
      {LEAD}
      <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer">
        {PROVIDER}
      </a>
    </>
  );
}

/** The dot between two parts, held to both of them, so a line can break inside a part but never next to a dot. */
export const GLUED_DOT = "\u00a0·\u00a0";

/**
 * `lines`: the credit is a line of its own, so it is a DotLine: it breaks only between its parts and never starts or
 * ends a line with a dot. Without it the credit stays inline, for the places where it ends a sentence, with
 * its dots held to their neighbours.
 */
export function Credit({
  quotes = true,
  balances = false,
  quotesLabel = "Sell quotes: Jupiter",
  lines = false,
}: {
  quotes?: boolean;
  balances?: boolean;
  quotesLabel?: string;
  lines?: boolean;
}) {
  if (lines)
    return (
      <DotLine
        testId="attribution"
        parts={[<Provider key="p" />, quotes ? quotesLabel : null, balances ? "Balances: Solana" : null]}
      />
    );
  return (
    <span data-testid="attribution">
      <Provider />
      {quotes ? `${GLUED_DOT}${quotesLabel}` : null}
      {balances ? `${GLUED_DOT}Balances: Solana` : null}
    </span>
  );
}

/**
 * A caption line with the credit at its end: "<children> · Powered by CoinGecko API · Sell quotes: Jupiter".
 * `children` may be a list of its own parts. It flows as text (a list of whole parts would need a third line on
 * phones), with each dot held to its neighbours, so no line starts or ends with a dot.
 */
export function SourceLine({
  children,
  className = "lt-src",
  balances = false,
}: {
  children?: ReactNode;
  className?: string;
  balances?: boolean;
}) {
  const lead = (Array.isArray(children) ? children : [children]).filter((p) => p !== null && p !== undefined);
  return (
    <p className={className}>
      {lead.map((part, i) => (
        <Fragment key={i}>
          {part}
          {GLUED_DOT}
        </Fragment>
      ))}
      <span data-testid="attribution">
        <Provider />
        {GLUED_DOT}Sell quotes: Jupiter
        {balances ? `${GLUED_DOT}Balances: Solana` : null}
      </span>
    </p>
  );
}

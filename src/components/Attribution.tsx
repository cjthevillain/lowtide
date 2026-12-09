/**
 * CoinGecko credit. Shown wherever CoinGecko data appears, inside the screen (design rule). The text and link come
 * from the contracts so the API payloads and the UI say the same thing.
 */
import type { ReactNode } from "react";
import { COINGECKO_API_URL, type COINGECKO_ATTRIBUTION_TEXT } from "@/contracts/client";
import { DotLine } from "./DotLine";

/** The credit line, word for word (the attribution check looks for this text in every page's imports). */
export const CREDIT_TEXT: typeof COINGECKO_ATTRIBUTION_TEXT = "Powered by CoinGecko API";

const PROVIDER = "CoinGecko API";
const LEAD = CREDIT_TEXT.slice(0, CREDIT_TEXT.length - PROVIDER.length);

/** The line's size and colour: the footnote, or the smaller line under a phone page's title. */
const SIZE = { footnote: "text-footnote text-fg-3", small: "text-[12px] leading-4 text-fg-2" } as const;

/** The one link style in a credit line, for the CoinGecko link and Sources alike. */
const LINK = "text-fg-2 underline underline-offset-2 hover:text-fg-1";

export function Attribution({
  quotes = true,
  note,
  onSources,
  size = "footnote",
  className = "",
}: {
  /** Add "· Sell quotes: Jupiter", or these words for the quotes instead. */
  quotes?: boolean | string;
  /** A second line, e.g. "Quoted 18:11 to 18:14" (LocalTime). */
  note?: ReactNode;
  /** Add "· Sources", which opens "Where this data came from". Its 44 px hit area does not grow the line. */
  onSources?: () => void;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  const quoteWords = typeof quotes === "string" ? quotes : quotes ? "Sell quotes: Jupiter" : null;
  const credit = (
    <>
      {LEAD}
      <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
        {PROVIDER}
      </a>
    </>
  );
  // Where the line is too narrow for all of it (phones), it breaks between its parts, never inside one, and no line
  // ends or starts with a dot (DotLine).
  return (
    <p className={`${SIZE[size]} ${className}`} data-testid="attribution">
      <DotLine parts={[credit, quoteWords, onSources ? <SourcesLink onClick={onSources} /> : null]} />
      {note ? <span className="block">{note}</span> : null}
    </p>
  );
}

/**
 * "Sources" in a credit line: 44 px to tap through a pseudo-element over the line above and below, so the line keeps
 * its height and the focus ring hugs the word.
 */
export function SourcesLink({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      data-testid="sources-link"
      className={`relative rounded-tile after:absolute after:inset-x-0 after:-inset-y-3.5 after:content-[''] ${LINK}`}
    >
      Sources
    </button>
  );
}

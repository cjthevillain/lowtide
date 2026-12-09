/**
 * CoinGecko credit. Shown wherever CoinGecko data appears, inside the screen (design rule). The text and link come
 * from the contracts so the API payloads and the UI say the same thing.
 */
import type { ReactNode } from "react";
import { COINGECKO_API_URL, type COINGECKO_ATTRIBUTION_TEXT } from "@/contracts/client";

/** The credit line, word for word (the attribution check looks for this text in every page's imports). */
export const CREDIT_TEXT: typeof COINGECKO_ATTRIBUTION_TEXT = "Powered by CoinGecko API";

const PROVIDER = "CoinGecko API";
const LEAD = CREDIT_TEXT.slice(0, CREDIT_TEXT.length - PROVIDER.length);

/** The line's size and colour: the footnote, or the smaller line under a phone page's title. */
const SIZE = { footnote: "text-footnote text-fg-3", small: "text-[12px] leading-4 text-fg-2" } as const;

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
      <a
        href={COINGECKO_API_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="text-fg-2 underline underline-offset-2 hover:text-fg-1"
      >
        {PROVIDER}
      </a>
    </>
  );
  if (!onSources) {
    return (
      <p className={`${SIZE[size]} ${className}`} data-testid="attribution">
        <span>{credit}</span>
        {quoteWords ? <span> · {quoteWords}</span> : null}
        {note ? <span className="block">{note}</span> : null}
      </p>
    );
  }
  // Where the line is too narrow for all of it (phones), it breaks between its parts, never inside one.
  return (
    <p className={`text-balance ${SIZE[size]} ${className}`} data-testid="attribution">
      <span className="whitespace-nowrap">{credit} ·</span>
      {quoteWords ? (
        <>
          {" "}
          <span className="whitespace-nowrap">{quoteWords} ·</span>
        </>
      ) : null}{" "}
      <SourcesLink onClick={onSources} />
      {note ? <span className="block">{note}</span> : null}
    </p>
  );
}

/** "Sources" in a credit line: 44 px to tap, taken back by negative margins so the 16 px line keeps its height. */
export function SourcesLink({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      data-testid="sources-link"
      className="-mx-1 -my-3.5 inline-flex min-h-chip items-center rounded-pill px-1 align-baseline font-semibold text-accent hover:underline hover:underline-offset-2"
    >
      Sources
    </button>
  );
}

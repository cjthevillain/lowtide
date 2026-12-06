/**
 * CoinGecko credit. Shown wherever CoinGecko data appears, inside the screen (design rule). The text and link come
 * from the contracts so the API payloads and the UI say the same thing.
 */
import { COINGECKO_API_URL, type COINGECKO_ATTRIBUTION_TEXT } from "@/contracts/client";

/** The credit line, word for word (the attribution check looks for this text in every page's imports). */
export const CREDIT_TEXT: typeof COINGECKO_ATTRIBUTION_TEXT = "Powered by CoinGecko API";

const PROVIDER = "CoinGecko API";
const LEAD = CREDIT_TEXT.slice(0, CREDIT_TEXT.length - PROVIDER.length);

export function Attribution({
  quotes = true,
  note,
  onSources,
  className = "",
}: {
  /** Add "· Sell quotes: Jupiter". */
  quotes?: boolean;
  /** A second line, e.g. "Quoted 2 Dec 2026, 14:01 to 14:04 UTC". */
  note?: string;
  /** Add "· Sources", which opens "Where this data came from". Its 44 px hit area does not grow the line. */
  onSources?: () => void;
  className?: string;
}) {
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
      <p className={`text-footnote text-fg-3 ${className}`} data-testid="attribution">
        <span>{credit}</span>
        {quotes ? <span> · Sell quotes: Jupiter</span> : null}
        {note ? <span className="block">{note}</span> : null}
      </p>
    );
  }
  // Where the line is too narrow for all of it (phones), it breaks between its parts, never inside one.
  return (
    <p className={`text-balance text-footnote text-fg-3 ${className}`} data-testid="attribution">
      <span className="whitespace-nowrap">{credit} ·</span>
      {quotes ? (
        <>
          {" "}
          <span className="whitespace-nowrap">Sell quotes: Jupiter ·</span>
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

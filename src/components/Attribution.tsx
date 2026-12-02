/**
 * CoinGecko credit. Shown wherever CoinGecko data appears, inside the screen (design rule). The text and link come
 * from the contracts so the API payloads and the UI say the same thing.
 */
import { COINGECKO_API_URL, type COINGECKO_ATTRIBUTION_TEXT } from "@/contracts/client";

/** The credit line, word for word (the attribution check looks for this text in every page's imports). */
export const CREDIT_TEXT: typeof COINGECKO_ATTRIBUTION_TEXT = "Data: CoinGecko API";

export function Attribution({
  quotes = true,
  note,
  className = "",
}: {
  /** Add "· Sell quotes: Jupiter". */
  quotes?: boolean;
  /** A second line, e.g. "Quoted 2 Dec 2026, 14:01 to 14:04 UTC". */
  note?: string;
  className?: string;
}) {
  const [label, provider] = CREDIT_TEXT.split(": ");
  return (
    <p className={`text-footnote text-fg-3 ${className}`} data-testid="attribution">
      <span>
        {label}:{" "}
        <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer" className="text-fg-2 underline underline-offset-2 hover:text-fg-1">
          {provider}
        </a>
      </span>
      {quotes ? <span> · Sell quotes: Jupiter</span> : null}
      {note ? <span className="block">{note}</span> : null}
    </p>
  );
}

/**
 * Reading a page's server HTML as text, before any script runs: what a crawler, a slow phone or a page with scripts
 * off gets first. The same reading as `npm run smoke:live`.
 */
import { COINGECKO_API_URL, COINGECKO_ATTRIBUTION_TEXT } from "../../src/contracts/constants";

/** The visible text of an HTML document (scripts, styles and React's text separators taken out). */
export const visibleText = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

/** True when the HTML carries the CoinGecko credit word for word, with its link. */
export const hasCredit = (html: string) =>
  visibleText(html).includes(COINGECKO_ATTRIBUTION_TEXT) && html.includes(`href="${COINGECKO_API_URL}"`);

/**
 * The browser tab says the answer. On a wallet page the title starts with "Checking…" while quotes come in, then
 * "75% real"; on a token page "JUP · 99% real". The % is the share rule (rounded down, "≈100" when the quote beat the
 * screen price). Without an answer ("Not available") the route's own title stays. The SVG favicon's water rises to the
 * same level (favicon.ts); the route's title and the plain favicon come back when the page goes.
 */
import { useEffect } from "react";
import {
  EXAMPLE_ADDRESS,
  sharePctLabel,
  sharePctOf,
  shareSymbol,
  type PctRealOrUnknown,
  type TokenDetail,
  type WalletReport,
} from "@/contracts/client";
import { shortAddress } from "@/lib/format";

export const FAVICON_HREF = "/brand/favicon.svg?v=2";
const ICON = 'link[rel="icon"][type="image/svg+xml"]';

/** The route's own titles (as the route heads write them). */
export const walletBaseTitle = (address: string) =>
  `${address === EXAMPLE_ADDRESS ? "Example basket" : `Wallet ${shortAddress(address)}`} · Lowtide`;
export const tokenBaseTitle = (mint: string) => `Token ${shortAddress(mint)} · Lowtide`;

const pctLabel = (p: PctRealOrUnknown) =>
  p.value === null ? null : sharePctLabel({ pct: sharePctOf(p.value, p.priceLag), about: p.priceLag });

/** "Checking… · Wallet 7xKX…a9Fq · Lowtide" while quotes come in, then "75% real · …"; null keeps the route's. */
export function walletTitle(address: string, report: WalletReport | null): string | null {
  if (!report) return null;
  if (!report.progress.complete) return `Checking… · ${walletBaseTitle(address)}`;
  const label = pctLabel(report.totals.pctReal);
  return label === null ? null : `${label}% real · ${walletBaseTitle(address)}`;
}

/** "JUP · 99% real · Lowtide" once the token's quote is in ("Token 7xKX…a9Fq" for a symbol that cannot be shown). */
export function tokenTitle(mint: string, detail: TokenDetail | null): string | null {
  if (!detail || detail.holding.status === "checking") return null;
  const label = pctLabel(detail.holding.pctReal);
  if (label === null) return null;
  return `${shareSymbol(detail.token.symbol) ?? `Token ${shortAddress(mint)}`} · ${label}% real · Lowtide`;
}

/** Set the tab's title while `text` is not null; the route's title comes back on null and when the page goes. */
export function useDocumentTitle(text: string | null): void {
  useEffect(() => {
    if (text === null) return;
    const before = document.title;
    document.title = text;
    return () => {
      if (document.title === text) document.title = before;
    };
  }, [text]);
}

/**
 * Fill the SVG favicon's water to `p` (0 to 1); the plain favicon comes back on null and when the page goes. The
 * drawing (favicon.ts) loads only once there is a level to draw, so it is not in the page's first load.
 */
export function useFaviconLevel(p: number | null): void {
  const level = p === null ? null : Math.round(Math.min(1, Math.max(0, p)) * 1000) / 1000;
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>(ICON);
    if (!link || level === null) return;
    let gone = false;
    void import("./favicon").then((m) => {
      if (!gone) link.setAttribute("href", `data:image/svg+xml,${encodeURIComponent(m.faviconSvg(level))}`);
    });
    return () => {
      gone = true;
      link.setAttribute("href", FAVICON_HREF);
    };
  }, [level]);
}

const levelOf = (p: PctRealOrUnknown) => (p.value === null ? null : p.value / 100);

/** A wallet page's tab: title and favicon. */
export function useWalletTab(address: string, report: WalletReport | null): void {
  useDocumentTitle(walletTitle(address, report));
  useFaviconLevel(report?.progress.complete ? levelOf(report.totals.pctReal) : null);
}

/** A token page's tab: title and favicon. */
export function useTokenTab(mint: string, detail: TokenDetail | null): void {
  useDocumentTitle(tokenTitle(mint, detail));
  useFaviconLevel(detail && detail.holding.status !== "checking" ? levelOf(detail.holding.pctReal) : null);
}

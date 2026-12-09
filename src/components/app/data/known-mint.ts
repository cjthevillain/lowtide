/**
 * Is a pasted address a token rather than a wallet? Asked in the browser before a wallet field opens a page, so a token
 * address goes straight to Check instead of to /w/<address> first (where the server would answer "not a wallet" and
 * the page would then move on to Check).
 *
 * First what this tab already knows, with no call: the dollar coins and wrapped SOL, tokens looked up or checked here,
 * the market lists and the rows of wallets already loaded. Otherwise one read-only call to the public Solana RPC (the
 * same endpoint the Content Security Policy allows for wallets): whose program owns the account, and whether it is a
 * mint. Any failure or a slow answer means "not known to be a token", and the field opens the wallet page as before.
 */
import {
  EXAMPLE_ADDRESSES,
  USDC_MINT,
  USDT_MINT,
  WSOL_MINT,
  type MarketLists,
  type TokenInfo,
  type WalletReport,
} from "@/contracts/client";
import type { useNavigate } from "@tanstack/react-router";
import { readRecent } from "../check/recent";
import { keys } from "./api";
import { markMintRedirect } from "./mint-redirect";
import { walletInViewNow } from "./session";
import { peek } from "./store";

const RPC = "https://api.mainnet-beta.solana.com";
const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
/** A mint with no extensions is 82 bytes; a Token-2022 account with extensions says its type at byte 165 (1 = mint). */
const MINT_SIZE = 82;
const TYPE_AT = 165;
/** Past this the wallet page opens as before: the server still sends a token address on to Check. */
const LOOKUP_MS = 1500;

/** A token this tab already has facts for (no call). */
export function knownMint(address: string): boolean {
  if (address === WSOL_MINT || address === USDC_MINT || address === USDT_MINT) return true;
  if (peek<TokenInfo>(keys.tokenInfo(address))) return true;
  if (readRecent().some((r) => r.mint === address)) return true;
  const lists = peek<MarketLists>(keys.marketLists());
  const listed = lists ? [lists.trending, lists.new].flatMap((l) => ("rows" in l ? l.rows : [])) : [];
  if (listed.some((r) => r.token.mint === address)) return true;
  const wallets = [...EXAMPLE_ADDRESSES, walletInViewNow()].flatMap((a) =>
    a ? [peek<WalletReport>(keys.wallet(a))] : [],
  );
  return wallets.some((w) => w?.holdings.some((h) => h.token.mint === address));
}

/** What the account's owner and bytes say: a mint, or not (a wallet, a token account, nothing there). */
export function isMintAccount(owner: string, slice: Uint8Array): boolean {
  if (owner !== SPL_TOKEN_PROGRAM && owner !== TOKEN_2022_PROGRAM) return false;
  // The slice starts at byte 82: nothing back means the account is exactly a mint's size.
  if (slice.length === 0) return true;
  return owner === TOKEN_2022_PROGRAM && slice.length > TYPE_AT - MINT_SIZE && slice[TYPE_AT - MINT_SIZE] === 1;
}

async function rpcSaysMint(address: string): Promise<boolean> {
  try {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getAccountInfo",
        params: [address, { encoding: "base64", dataSlice: { offset: MINT_SIZE, length: TYPE_AT - MINT_SIZE + 1 } }],
      }),
      signal: AbortSignal.timeout(LOOKUP_MS),
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { result?: { value?: { owner?: unknown; data?: unknown } | null } };
    const v = body.result?.value;
    if (!v || typeof v.owner !== "string" || !Array.isArray(v.data) || typeof v.data[0] !== "string") return false;
    return isMintAccount(
      v.owner,
      Uint8Array.from(atob(v.data[0]), (c) => c.charCodeAt(0)),
    );
  } catch {
    return false;
  }
}

/** Whether a wallet field's address should open Check instead: known here, or the RPC says it is a mint. */
export async function isTokenAddress(address: string): Promise<boolean> {
  if (EXAMPLE_ADDRESSES.includes(address as never)) return false;
  return knownMint(address) || rpcSaysMint(address);
}

/**
 * Open what a wallet field holds: Check for a token address (with Check's "that's a token address" note), else the
 * wallet's report. `beforeGo` runs just before the move (a dialog closes then).
 */
export async function openAddress(
  navigate: ReturnType<typeof useNavigate>,
  address: string,
  beforeGo?: () => void,
): Promise<void> {
  const token = await isTokenAddress(address);
  beforeGo?.();
  if (token) {
    markMintRedirect(address);
    await navigate({ to: "/check", search: { mint: address } });
  } else await navigate({ to: "/w/$address", params: { address } });
}

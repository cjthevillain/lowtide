/**
 * The lookalike reference: which coin each Solana mint belongs to (coins/list with platforms), and the biggest coins
 * by market cap (coins/markets), so a token that borrows a big coin's symbol or name can be caught.
 */
import type { z } from "zod";
import { WSOL_MINT } from "@/contracts/constants";
import type { Budget, EngineContext } from "../../context";
import type { CallResult } from "../../upstream";
import { CgCoinsList, CgCoinsMarkets } from "../schemas";
import { cgGet } from "./http";

export type CoinRef = { id: string; symbol: string; name: string };
/** A big coin (top by market cap): its Solana mint, or null when CoinGecko lists none (Bitcoin, for one). */
export type BigCoin = CoinRef & { mint: string | null; rank: number };
export type CoinIndex = {
  /** Solana mint -> the CoinGecko coin listed for it. */
  bySolanaMint: Map<string, CoinRef>;
  /** Normalised symbol or name -> big coins (top by market cap, with or without a Solana mint), biggest first. */
  bigBySymbol: Map<string, BigCoin[]>;
  bigByName: Map<string, BigCoin[]>;
  at: number;
};

/** How many of the largest coins count as "bigger tokens" for the lookalike check. */
const LOOKALIKE_TOP_COINS = 500;

export const normaliseWord = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** The coin index from the coin list and the market-cap pages (in page order: rank 1 is the biggest). */
function coinIndexOf(
  list: z.infer<typeof CgCoinsList>,
  byCap: z.infer<typeof CgCoinsMarkets>[],
  at: number,
): CoinIndex {
  const rankOf = new Map<string, number>();
  byCap.forEach((page, p) => page.forEach((c, i) => rankOf.has(c.id) || rankOf.set(c.id, p * 250 + i + 1)));
  const bySolanaMint = new Map<string, CoinRef>();
  const bigBySymbol = new Map<string, BigCoin[]>();
  const bigByName = new Map<string, BigCoin[]>();
  const add = (map: Map<string, BigCoin[]>, k: string, v: BigCoin) => {
    if (!k) return;
    const arr = map.get(k) ?? [];
    arr.push(v);
    arr.sort((a, b) => a.rank - b.rank);
    map.set(k, arr);
  };
  for (const c of list) {
    // Native SOL has no platform entry; on Solana it trades as the wrapped SOL mint.
    const mint = c.platforms?.solana?.trim() || (c.id === "solana" ? WSOL_MINT : "") || null;
    const ref = { id: c.id, symbol: c.symbol, name: c.name };
    if (mint) bySolanaMint.set(mint, ref);
    const rank = rankOf.get(c.id);
    if (rank !== undefined) {
      add(bigBySymbol, normaliseWord(c.symbol), { ...ref, mint, rank });
      add(bigByName, normaliseWord(c.name), { ...ref, mint, rank });
    }
  }
  return { bySolanaMint, bigBySymbol, bigByName, at };
}

/** Reads the coin list and the top LOOKALIKE_TOP_COINS by market cap (250 a page) at once; any failure fails it. */
export async function fetchCoinIndex(
  ctx: EngineContext,
  deadline?: number,
  budget?: Budget | null,
): Promise<CallResult<CoinIndex>> {
  const pages = Math.ceil(LOOKALIKE_TOP_COINS / 250);
  const [list, ...markets] = await Promise.all([
    cgGet(ctx, "/coins/list?include_platform=true", CgCoinsList, { deadline, timeoutMs: 30_000, budget }),
    ...Array.from({ length: pages }, (_, i) =>
      cgGet(ctx, `/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${i + 1}`, CgCoinsMarkets, {
        deadline,
        budget,
      }),
    ),
  ]);
  if (!list.ok) return list;
  const byCap: z.infer<typeof CgCoinsMarkets>[] = [];
  for (const m of markets) {
    if (!m.ok) return m;
    byCap.push(m.value ?? []);
  }
  return { ...list, value: coinIndexOf(list.value ?? [], byCap, list.at) };
}

/**
 * "Where this data came from": one row per outside source for the screen in view, built only from the payloads
 * already on screen (no new calls). Each row says when the source was last read for this screen, its refresh target,
 * its health as the server saw it, and what this screen used it for. The status pill puts health first, then
 * freshness, judged against the refresh target as time passes.
 */
import {
  FRESHNESS_TTL_SEC,
  SAME_AS_BASE_LINE,
  SOURCE_STATUS_LABEL,
  USDC_MINT,
  roundTripNothingToCheck,
  type ExampleInfo,
  type ExternalSource,
  type Freshness,
  type MarketLists,
  type RoundTripCheck,
  type SourceHealth,
  type TokenDetail,
  type TokenInfo,
  type WalletReport,
} from "@/contracts/client";
import { formatAgo } from "@/lib/format";
import { freshnessAt, shownFreshness, type FreshState, type Tone } from "./report";

export type SourcesInput =
  | { screen: "wallet"; report: WalletReport }
  | { screen: "token"; detail: TokenDetail }
  | { screen: "check"; lists: MarketLists | null; info: TokenInfo | null; check: RoundTripCheck | null };

export type SourceRow = {
  source: ExternalSource;
  /** When the newest value from this source on this screen was read; null when nothing was read. */
  readAt: string | null;
  ttlSec: number;
  health: SourceHealth | null;
  /** What this screen uses the source for (chips from 1024 px, one sentence below). */
  usedFor: readonly string[];
  /** A source this screen has not read yet: what it is for, instead of a read time. */
  notUsed: string | null;
  /** Added to the end of the meta line. */
  note: string | null;
};

export type SourcesModel = {
  /** When the screen's numbers were put together ("These numbers are from 3 min ago."). */
  at: string;
  example: ExampleInfo | null;
  rows: SourceRow[];
};

export const ORDER: readonly ExternalSource[] = ["coingecko", "jupiter", "solana_rpc"];

const TOKEN_DETAILS = "Token details (decimals, transfer-fee settings)";
const TOP_500 = "Top 500 coins (lookalike check)";

/** "Used here for", per screen and source, in chip form. */
export const USED_FOR = {
  wallet: {
    coingecko: [
      "Token prices",
      "24\u00a0h change",
      "Pool sizes",
      "24\u00a0h volume",
      "Top pool",
      "USDC price",
      TOP_500,
    ],
    jupiter: ["Sell quotes for each whole bag", "Sell routes", "Exit door test sales"],
    solana_rpc: ["Balances", "Token accounts", TOKEN_DETAILS, "Network fee"],
    exampleRpc: [TOKEN_DETAILS, "Network fee"],
  },
  token: {
    coingecko: [
      "Price and 24\u00a0h change",
      "Pools on the sell route",
      "Pool fee, size, age, volume",
      "Pool price, last 24 hours",
      "Holders",
      "Top 10 share",
      "Creator share",
      TOP_500,
    ],
    jupiter: ["Sell quote for the whole amount", "Sell route", "Exit door test sales"],
    solana_rpc: ["Balance", TOKEN_DETAILS, "Network fee"],
    exampleRpc: [TOKEN_DETAILS, "Network fee"],
  },
  checkBefore: {
    coingecko: [
      "Trading now on Solana",
      "New pools on Solana",
      "Pool size, age, 24\u00a0h volume",
      "Token name, price and pools, once you paste one",
    ],
  },
  checkAfter: {
    coingecko: [
      "Token name, price and 24\u00a0h change",
      "Pools (first 20, 3 largest shown)",
      "Liquidity and 24\u00a0h volume",
      "Holders, top 10 and creator share",
      TOP_500,
      "Trending and New lists",
    ],
    jupiter: ["Buy quote", "Sell-back quote", "Routes"],
    solana_rpc: ["Token program", "Transfer fee", "Mint and freeze settings"],
  },
} as const;

/** What a source not read yet on Check is for. */
export const NOT_USED = {
  jupiter: "Buy and sell quotes come when you check a token. The wallet list shows the last wallet check.",
  solana_rpc: "Reads the token program and any transfer fee when you paste a token.",
} as const;

export const EXAMPLE_RPC_NOTE = "amounts are fixed examples, so no balances were read";

const healthOf = (lists: (SourceHealth[] | undefined)[], source: ExternalSource): SourceHealth | null => {
  for (const l of lists) {
    const h = l?.find((x) => x.source === source);
    if (h) return h;
  }
  return null;
};

const ttlOf = (f: Freshness | undefined, source: ExternalSource) => f?.targetTtlSec || FRESHNESS_TTL_SEC[source];

function payloadRows(
  freshness: Record<ExternalSource, Freshness>,
  health: SourceHealth[],
  used: {
    coingecko: readonly string[];
    jupiter: readonly string[];
    solana_rpc: readonly string[];
    exampleRpc: readonly string[];
  },
  example: boolean,
): SourceRow[] {
  return ORDER.map((source) => ({
    source,
    readAt: freshness[source]?.fetchedAt ?? null,
    ttlSec: ttlOf(freshness[source], source),
    health: healthOf([health], source),
    usedFor: source === "solana_rpc" && example ? used.exampleRpc : used[source],
    notUsed: null,
    note: source === "solana_rpc" && example ? EXAMPLE_RPC_NOTE : null,
  }));
}

/**
 * When a round trip's quotes were read: the oldest of them, as the wallet's freshness is judged. A quote can be reused
 * from a check seconds before, or served from before when Jupiter turns calls away, so the check's own time could hide
 * it. The check's time when no quote has a time.
 */
function quotesReadAt(check: RoundTripCheck): string {
  const times = check.rows.flatMap((r) => [r.buy, r.sell].flatMap((q) => ("at" in q ? [q.at] : [])));
  return times.sort()[0] ?? check.snapshotAt;
}

/** When CoinGecko's market lists were read: the newer of the two lists, else when the answer was put together. */
function listsReadAt(lists: MarketLists): string {
  const times = [lists.trending, lists.new].flatMap((l) => ("rows" in l ? [l.at] : []));
  return times.sort().at(-1) ?? lists.at;
}

export function sourcesModel(input: SourcesInput): SourcesModel {
  if (input.screen === "wallet") {
    const r = input.report;
    return {
      at: r.snapshotAt,
      example: r.example,
      rows: payloadRows(r.freshness, r.sourceHealth, USED_FOR.wallet, r.example !== null),
    };
  }
  if (input.screen === "token") {
    const d = input.detail;
    return {
      at: d.snapshotAt,
      example: d.example,
      rows: payloadRows(d.freshness, d.sourceHealth, USED_FOR.token, d.example !== null),
    };
  }
  // Check: CoinGecko from the token info once a token is picked (else the market lists), the token program and
  // transfer fee from the token info, and Jupiter from the round trip. A source with nothing read says what it is for.
  const { lists, info, check } = input;
  const health = [check?.sourceHealth, info?.sourceHealth, lists?.sourceHealth];
  const after = check !== null;
  // USDC's round trip asks Jupiter for nothing (the round trip buys with USDC), so Jupiter reads as not used. Known
  // from the mint: Check never asks for USDC's round trip, so there is usually no check to look at.
  const quoted = check && !roundTripNothingToCheck(check) ? check : null;
  const sameAsBase = (info?.token.mint ?? check?.token.mint) === USDC_MINT;
  const cgAt = info?.freshness.coingecko.fetchedAt ?? (lists ? listsReadAt(lists) : null);
  const rows: SourceRow[] = [
    {
      source: "coingecko",
      readAt: cgAt,
      ttlSec: ttlOf(info?.freshness.coingecko, "coingecko"),
      health: healthOf(health, "coingecko"),
      usedFor: info || after ? USED_FOR.checkAfter.coingecko : USED_FOR.checkBefore.coingecko,
      notUsed: null,
      note: null,
    },
    {
      source: "jupiter",
      readAt: quoted ? quotesReadAt(quoted) : null,
      ttlSec: FRESHNESS_TTL_SEC.jupiter,
      health: healthOf(health, "jupiter"),
      usedFor: quoted ? USED_FOR.checkAfter.jupiter : [],
      notUsed: quoted ? null : sameAsBase ? SAME_AS_BASE_LINE : NOT_USED.jupiter,
      note: null,
    },
    {
      source: "solana_rpc",
      readAt: info?.freshness.solana_rpc.fetchedAt ?? null,
      ttlSec: ttlOf(info?.freshness.solana_rpc, "solana_rpc"),
      health: healthOf(health, "solana_rpc"),
      usedFor: info ? USED_FOR.checkAfter.solana_rpc : [],
      notUsed: info ? null : NOT_USED.solana_rpc,
      note: null,
    },
  ];
  const at = check?.snapshotAt ?? info?.at ?? lists?.at ?? new Date(0).toISOString();
  return { at, example: null, rows };
}

/** One source's freshness as shown; with the screen's snapshot time `at`, by the same rule as the freshness label. */
export function rowFreshness(row: SourceRow, now: number, at?: string): FreshState {
  const state = freshnessAt(
    { source: row.source, fetchedAt: row.readAt, targetTtlSec: row.ttlSec, state: "unknown" },
    now,
  );
  return shownFreshness(state, at, now);
}

/** The worst freshness across the sources read for this screen (the label's rule). */
export function worstRowFreshness(rows: SourceRow[], now: number, at?: string): FreshState {
  const rank: Record<FreshState, number> = { unknown: -1, live: 0, recent: 1, stale: 2 };
  return rows.map((r) => rowFreshness(r, now, at)).reduce<FreshState>((w, s) => (rank[s] > rank[w] ? s : w), "unknown");
}

export type SourcePill = { text: string; tone: Tone };

/** Health first (down, partly down, slow), then freshness; "Not used yet" when nothing was read for this screen. */
export function sourcePill(row: SourceRow, now: number, at?: string): SourcePill {
  const s = row.health?.status;
  if (s === "down" || s === "degraded") return { text: SOURCE_STATUS_LABEL[s], tone: "down" };
  if (s === "slow") return { text: SOURCE_STATUS_LABEL.slow, tone: "warn" };
  switch (rowFreshness(row, now, at)) {
    case "live":
      return { text: SOURCE_STATUS_LABEL.ok, tone: "up" };
    case "recent":
      return { text: "Recent", tone: "warn" };
    case "stale":
      return { text: "Out of date", tone: "warn" };
    default:
      // USDC's Check never quotes, so Jupiter is not used there at all, not "yet".
      return { text: row.notUsed === SAME_AS_BASE_LINE ? "Not used" : "Not used yet", tone: "neutral" };
  }
}

/** "Read 12s ago · refresh target 60s", with "· rate limited" and the row's note; a cached value when down. */
export function sourceMeta(row: SourceRow, now: number): string {
  if (!row.readAt && row.notUsed) return row.notUsed;
  const h = row.health;
  const cached = h?.status === "down" ? h.showingCachedFrom : null;
  const read = cached
    ? `${row.source === "jupiter" ? "Last quote" : "Last value"} ${formatAgo(cached, now)}`
    : row.readAt
      ? `Read ${formatAgo(row.readAt, now)}`
      : "Nothing read yet";
  return [read, `refresh target ${row.ttlSec}s`, h?.rateLimited ? "rate limited" : null, row.note]
    .filter(Boolean)
    .join(" · ");
}

/** The phone form of "Used here for": lower case (an acronym keeps its capitals), joined, with a full stop. */
export function usedForSentence(items: readonly string[]): string {
  return items.map((t) => (/^[A-Z]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1))).join(", ") + ".";
}

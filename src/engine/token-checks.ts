/**
 * The token's checks, in plain words: Check's verdict runs seven of them (pool age, the 24-hour price move, the top 10
 * wallets, the creator, a lookalike name, a transfer tax, mint and freeze), each with its value in words and whether
 * it stands out, plus the lines for the ones that do. The token page words its holder and authority lines with the
 * same helpers, so a fact reads the same on both pages. A fact that could not be read has no value and never stands out.
 */
import type { Reason, TokenCheck } from "@/contracts";
import { creatorIsHigh, poolIsNew, priceMoveIsBig, top10IsHigh } from "@/contracts/rules";
import { formatHours } from "@/contracts/format";
import { lookalikeWords } from "./holding-reasons";
import type { LookalikeHit } from "./lookalike";
import { iso } from "./sourced";
import { ageWords, changeWords, cleanLabel, pctWords } from "./words";

export const top10Words = (pct: number) => `The top 10 wallets hold ${pctWords(pct)} of the supply.`;
export const creatorWords = (pct: number) => `The creator holds ${pctWords(pct)} of the supply.`;
export const MINT_LINE = "Someone can still make more of this token.";
export const FREEZE_LINE = "Someone can still freeze wallets that hold it, so they can’t sell.";
/** Both authorities on: one check, so one line, and the count above the lines matches them. */
export const MINT_FREEZE_LINE = "Someone can still make more of this token and freeze wallets that hold it.";
export const transferTaxWords = (bps: number) =>
  `This token takes a ${pctWords(bps / 100)} fee on every sale and every buy, so you pay it on the way in and again on the way out.`;

/** A fact the checks read, with when it was read; null when it could not be read. */
type Read<V> = { value: V; at: number } | null;

export type TokenCheckFacts = {
  /** The largest pool's age in hours. */
  poolAgeHours: Read<number>;
  /** CoinGecko's 24-hour price change, in percent. */
  change24hPct: Read<number>;
  top10Pct: Read<number>;
  creatorPct: Read<number>;
  /** The bigger coin the token copies (value null: none found); null when the coin list could not be read. */
  lookalike: Read<LookalikeHit | null>;
  /** The transfer fee in force, in basis points. */
  transferBps: Read<number>;
  authorities: Read<{ mint: boolean; freeze: boolean }>;
};

export type TokenChecks = { checks: TokenCheck[]; lines: Reason[] };

type Built = { check: TokenCheck; lines: Reason[] };

const line = (code: string, tone: Reason["tone"], text: string, source: Reason["source"], at: number): Reason => ({
  code,
  tone,
  text,
  source,
  at: iso(at),
});

/** One check: unknown when the fact is missing; else its value words, and its lines when it stands out. */
function checkOf<V>(
  id: TokenCheck["id"],
  label: string,
  source: TokenCheck["source"],
  fact: Read<V>,
  read: (v: V, at: number) => { value: string; lines: Reason[] },
): Built {
  if (!fact) return { check: { id, label, value: null, standsOut: false, source }, lines: [] };
  const r = read(fact.value, fact.at);
  return { check: { id, label, value: r.value, standsOut: r.lines.length > 0, source }, lines: r.lines };
}

/** The seven checks, in the verdict's order, and the line of each that stands out (one per check, in the same order). */
export function tokenChecksOf(f: TokenCheckFacts): TokenChecks {
  const built: Built[] = [
    checkOf("pool_age", "Pool age", "coingecko", f.poolAgeHours, (h, at) => ({
      value: formatHours(h),
      lines: poolIsNew(h) ? [line("pool_age", "warn", `The largest pool opened ${ageWords(h)}.`, "coingecko", at)] : [],
    })),
    checkOf("price_24h", "Price, 24 hours", "coingecko", f.change24hPct, (pct, at) => {
      const dir = pct < 0 ? "down" : "up";
      // The value to one decimal, like the token picker; the line in whole numbers, like every other line.
      const value = changeWords(pct);
      const words = pctWords(pct);
      return {
        value: value === null ? "No change" : `${pct < 0 ? "Down" : "Up"} ${value}`,
        lines: priceMoveIsBig(pct)
          ? [line("price_move", "warn", `The price is ${dir} ${words} in the last 24 hours.`, "coingecko", at)]
          : [],
      };
    }),
    checkOf("top10", "Top 10 wallets", "coingecko", f.top10Pct, (pct, at) => ({
      value: `Hold ${pctWords(pct)}`,
      lines: top10IsHigh(pct) ? [line("top10", "warn", top10Words(pct), "coingecko", at)] : [],
    })),
    checkOf("creator", "Creator", "coingecko", f.creatorPct, (pct, at) => ({
      value: `Holds ${pctWords(pct)}`,
      lines: creatorIsHigh(pct) ? [line("creator_share", "warn", creatorWords(pct), "coingecko", at)] : [],
    })),
    checkOf("lookalike", "Lookalike name", "coingecko", f.lookalike, (hit, at) => ({
      value: hit ? `Same ${hit.matchedOn} as ${cleanLabel(hit.name, 60) ?? "a bigger coin"}` : "None found",
      lines: hit ? [line("lookalike", "bad", lookalikeWords(hit), "coingecko", at)] : [],
    })),
    checkOf("transfer_tax", "Token fee", "solana_rpc", f.transferBps, (bps, at) => ({
      value: bps > 0 ? `${pctWords(bps / 100)} each time` : "None",
      lines: bps > 0 ? [line("transfer_fee", "warn", transferTaxWords(bps), "solana_rpc", at)] : [],
    })),
    checkOf("authorities", "Token controls", "solana_rpc", f.authorities, (a, at) => ({
      value:
        a.mint && a.freeze
          ? "Can make more, can freeze"
          : a.mint
            ? "Can make more"
            : a.freeze
              ? "Can freeze wallets"
              : "None left",
      lines:
        a.mint && a.freeze
          ? [line("mint_freeze_authority", "warn", MINT_FREEZE_LINE, "solana_rpc", at)]
          : a.mint
            ? [line("mint_authority", "warn", MINT_LINE, "solana_rpc", at)]
            : a.freeze
              ? [line("freeze_authority", "warn", FREEZE_LINE, "solana_rpc", at)]
              : [],
    })),
  ];
  return { checks: built.map((b) => b.check), lines: built.flatMap((b) => b.lines) };
}

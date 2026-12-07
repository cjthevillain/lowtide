/**
 * The labelled example baskets. Neither is anybody's wallet: real tokens with fixed example amounts (chosen once from a
 * target USD value per token). Every number in their reports is read live like any wallet: prices from CoinGecko,
 * quotes from Jupiter, mint facts from the RPC.
 *  - Simple (example-basket), behind "Try an example basket": six tokens from liquid to illiquid. The same mints and
 *    amounts are recorded by scripts/fixtures/record-example-basket.mjs (a unit test keeps them equal).
 *  - Messy (example-messy): tokens picked so that one basket shows the hard cases: a transfer tax, a lookalike name, a
 *    token nobody will buy, a price that slips, one that sells in full and a dead one. Which status each row gets is
 *    whatever the live quotes say; nothing here fixes it. Recorded by scripts/fixtures/record-example-messy.ts.
 *
 * The amounts are fixed, so a basket needs no balances from the RPC. The simple basket's mint facts (decimals, token
 * program, no transfer-fee extension, mint and freeze authority revoked) are read from the RPC like any token's; when
 * the RPC cannot give them, the fixed facts below are used instead. Each is a fact that cannot change once set on chain:
 * decimals and the program never change, a Token-2022 extension cannot be added after the mint is created, and a
 * revoked authority cannot come back. They were read on chain at EXAMPLE_FACTS_CHECKED_AT (the engine golden
 * recording; a unit test compares them with it). So when the RPC is down, only the network fee is unknown.
 * The messy basket has no such fallback: one of its tokens still has a mint authority, which can change, so its
 * facts are only ever read live.
 */
import { EXAMPLE_ADDRESS, EXAMPLE_MESSY_ADDRESS, isExampleAddress, type ExampleAddress } from "@/contracts/constants";
import type { MintFacts } from "./sources/rpc";

export const EXAMPLE_LABEL = "Real tokens, live quotes, example amounts.";
export const EXAMPLE_MESSY_LABEL = "Real tokens picked for the hard cases. Live quotes, example amounts.";

export type ExampleToken = {
  symbol: string;
  mint: string;
  raw: string;
  decimals: number;
  program: "spl_token" | "token_2022";
};

export const EXAMPLE_BASKET: readonly ExampleToken[] = [
  {
    symbol: "SOL",
    mint: "So11111111111111111111111111111111111111112",
    raw: "2800000000",
    decimals: 9,
    program: "spl_token",
  },
  {
    symbol: "JUP",
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    raw: "1300000000",
    decimals: 6,
    program: "spl_token",
  },
  {
    symbol: "BONK",
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    raw: "12000000000000",
    decimals: 5,
    program: "spl_token",
  },
  {
    symbol: "DELIA",
    mint: "3gZmTYQwXBLj9cH1DCbH6xrv2xchP7DvpwoxnLx1z3q6",
    raw: "13000000000000",
    decimals: 6,
    program: "token_2022",
  },
  {
    symbol: "INFINITE",
    mint: "daKZvBEvEvtnX5nhHjoNiuSTWQu5EFWBEJDPkZnm7or",
    raw: "6900000000000",
    decimals: 6,
    program: "token_2022",
  },
  {
    symbol: "TED",
    mint: "AXZohNbw1YC1R17kE7NCSAQmnRgaW5qHCR4Gchm13z5Z",
    raw: "2800000000000",
    decimals: 6,
    program: "spl_token",
  },
];

export const EXAMPLE_MESSY_BASKET: readonly ExampleToken[] = [
  {
    symbol: "ZCAT",
    mint: "HcRLc9VDgjLeK154xDawfb1dmVJ98DoSqcwTHGqiDeJR",
    raw: "18000000000000",
    decimals: 9,
    program: "token_2022",
  },
  {
    symbol: "PEPE",
    mint: "PEPEqnuuCDbBC89p1u9vpnP1KQ2oj1xTcQBsjt9X55m",
    raw: "700000000000",
    decimals: 4,
    program: "spl_token",
  },
  {
    symbol: "DEV",
    mint: "pf5rhURKgTpjSo3BGHJWJjne7eCLLKhCTx4scMoBAGS",
    raw: "100000000000000000",
    decimals: 9,
    program: "spl_token",
  },
  {
    symbol: "Rabbit",
    mint: "ABTZw146nJeRBbsxHqxtZasNnwMJBKaYrfxVk6zSJGip",
    raw: "170000000000000",
    decimals: 6,
    program: "token_2022",
  },
  {
    symbol: "JUP",
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    raw: "1500000000",
    decimals: 6,
    program: "spl_token",
  },
  {
    symbol: "TED",
    mint: "AXZohNbw1YC1R17kE7NCSAQmnRgaW5qHCR4Gchm13z5Z",
    raw: "700000000000",
    decimals: 6,
    program: "spl_token",
  },
];

/** Each example basket's tokens and the line shown next to its numbers. */
export const EXAMPLES: Readonly<Record<ExampleAddress, { tokens: readonly ExampleToken[]; label: string }>> = {
  [EXAMPLE_ADDRESS]: { tokens: EXAMPLE_BASKET, label: EXAMPLE_LABEL },
  [EXAMPLE_MESSY_ADDRESS]: { tokens: EXAMPLE_MESSY_BASKET, label: EXAMPLE_MESSY_LABEL },
};

/** The `example` block of a report or token page: the basket's line for an example, null for a wallet. */
export function exampleInfoOf(address: string): { label: string; recordedAt: null } | null {
  return isExampleAddress(address) ? { label: EXAMPLES[address].label, recordedAt: null } : null;
}

/** When the fixed facts were read on chain (the engine golden recording, fixtures/engine/2026-12-03T10-38-33Z). */
export const EXAMPLE_FACTS_CHECKED_AT = "2026-12-03T10:38:33Z";

/** The simple basket's fixed mint facts, for when the RPC cannot give them (the messy basket has none). */
export function exampleFacts(): Map<string, MintFacts> {
  return new Map(
    EXAMPLE_BASKET.map((t) => [
      t.mint,
      {
        mint: t.mint,
        program: t.program,
        decimals: t.decimals,
        supply: null,
        transferFee: null,
        transferFeeReadable: true,
        metadata: null,
        freezeAuthority: false,
        mintAuthority: false,
      },
    ]),
  );
}

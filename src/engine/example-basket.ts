/**
 * The labelled example basket behind "Try an example basket" on the landing page: six real tokens, from liquid to
 * illiquid, with fixed example amounts (chosen once from a target USD value per token; they are not anybody's
 * wallet). Every number in its report is read live like any wallet: prices from CoinGecko, quotes from Jupiter.
 * The same mints and amounts are recorded by scripts/fixtures/record-example-basket.mjs (a unit test keeps them equal).
 *
 * The amounts are fixed, so the basket needs no balances from the RPC. Its mint facts (decimals, token program, no
 * transfer-fee extension, mint and freeze authority revoked) are read from the RPC like any token's; when the RPC
 * cannot give them, the fixed facts below are used instead. Each is a fact that cannot change once set on chain:
 * decimals and the program never change, a Token-2022 extension cannot be added after the mint is created, and a
 * revoked authority cannot come back. They were read on chain at EXAMPLE_FACTS_CHECKED_AT (the engine golden
 * recording; a unit test compares them with it). So when the RPC is down, only the network fee is unknown.
 */
import type { MintFacts } from "./sources/rpc";

export const EXAMPLE_LABEL = "Real tokens, live quotes, example amounts.";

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

/** When the fixed facts were read on chain (the engine golden recording, fixtures/engine/2026-12-03T10-38-33Z). */
export const EXAMPLE_FACTS_CHECKED_AT = "2026-12-03T10:38:33Z";

/** The basket's fixed mint facts, for when the RPC cannot give them. */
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

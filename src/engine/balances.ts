/**
 * What a wallet holds, from its token accounts under both token programs and its own SOL (or the example basket's
 * fixed amounts), and the empty accounts it could close for their rent.
 */
import { WSOL_MINT } from "@/contracts/constants";
import type { ExampleAddress } from "@/contracts/constants";
import { EXAMPLES } from "./example-basket";
import type { ParsedTokenAccount } from "./sources/schemas";

/** A mint's balance across the wallet's accounts: in accounts that can move, and in frozen ones. */
export type Balance = { raw: bigint; frozenRaw: bigint };

/** Every mint held with its balance, in the order read; native SOL is counted in the wSOL row (nativeRaw of it). */
export type Holdings = { balances: Map<string, Balance>; nativeRaw: bigint };

export type EmptyAccount = {
  account: string;
  mint: string;
  program: "spl_token" | "token_2022";
  lamports: bigint;
  withheld: boolean;
};
export type Cleanup = {
  emptyAccounts: number;
  frozenSkipped: number;
  reclaimableLamports: bigint;
  accounts: EmptyAccount[];
  at: number;
} | null;

const balanceIn = (balances: Map<string, Balance>, mint: string): Balance => {
  let b = balances.get(mint);
  if (!b) balances.set(mint, (b = { raw: 0n, frozenRaw: 0n }));
  return b;
};

/** An example basket's fixed amounts; its SOL (if any) stands for native SOL. */
export function exampleHoldings(address: ExampleAddress): Holdings {
  const balances = new Map<string, Balance>();
  for (const t of EXAMPLES[address].tokens) balanceIn(balances, t.mint).raw += BigInt(t.raw);
  return { balances, nativeRaw: balances.get(WSOL_MINT)?.raw ?? 0n };
}

/**
 * A wallet's holdings from its token accounts (SPL Token, then Token-2022) and its own lamports, and the empty
 * accounts it could close (biggest rent first). Native SOL shares the wSOL row with any wrapped SOL accounts.
 */
export function holdingsOf(
  spl: ParsedTokenAccount[],
  t22: ParsedTokenAccount[],
  lamports: number,
  at: number,
): { holdings: Holdings; cleanup: NonNullable<Cleanup> } {
  const balances = new Map<string, Balance>();
  let frozenEmpties = 0;
  const empty: EmptyAccount[] = [];
  const tagged = [...spl.map((a) => [a, "spl_token"] as const), ...t22.map((a) => [a, "token_2022"] as const)];
  for (const [a, program] of tagged) {
    const info = a.account.data.parsed.info;
    const amount = BigInt(info.tokenAmount.amount);
    const frozen = info.state === "frozen";
    if (amount === 0n && frozen) frozenEmpties++;
    else if (amount === 0n)
      empty.push({
        account: a.pubkey,
        mint: info.mint,
        program,
        lamports: BigInt(a.account.lamports),
        withheld: program === "token_2022" && hasWithheldFees(info.extensions),
      });
    else if (frozen) balanceIn(balances, info.mint).frozenRaw += amount;
    else balanceIn(balances, info.mint).raw += amount;
  }
  empty.sort((x, y) => (y.lamports > x.lamports ? 1 : y.lamports < x.lamports ? -1 : x.account < y.account ? -1 : 1));
  const nativeRaw = lamports > 0 ? BigInt(lamports) : 0n;
  if (nativeRaw > 0n) balanceIn(balances, WSOL_MINT).raw += nativeRaw;
  return {
    holdings: { balances, nativeRaw },
    cleanup: {
      emptyAccounts: empty.length,
      frozenSkipped: frozenEmpties,
      reclaimableLamports: empty.reduce((sum, e) => sum + e.lamports, 0n),
      accounts: empty,
      at,
    },
  };
}

/**
 * Whether a Token-2022 account still holds withheld transfer fees (the `transferFeeAmount` extension). Such an
 * account cannot be closed until they are harvested to the mint. An extension we cannot read counts as holding some.
 */
export function hasWithheldFees(extensions: { extension: string; state?: unknown }[] | undefined): boolean {
  const ext = extensions?.find((e) => e.extension === "transferFeeAmount");
  if (!ext) return false;
  const w = (ext.state as { withheldAmount?: unknown } | undefined)?.withheldAmount;
  if (typeof w === "number") return w > 0;
  if (typeof w === "string" && /^\d+$/.test(w)) return BigInt(w) > 0n;
  return true;
}

/**
 * Solana JSON-RPC: balances, token accounts under both token programs, mint facts (decimals, program, Token-2022
 * transfer fee and metadata), the epoch, and a live network fee estimate.
 */
import bs58 from "bs58";
import type { z } from "zod";
import { SALE_COMPUTE_UNITS_ASSUMED } from "@/contracts/rules";
import { parseRaw } from "../amounts";
import { TtlCache } from "../cache";
import type { Budget, EngineContext } from "../context";
import { callUpstream, type CallResult } from "../upstream";
import {
  GetAccountKinds,
  GetBalance,
  GetEpochInfo,
  GetFeeForMessage,
  GetLatestBlockhash,
  GetMultipleMints,
  GetRecentPrioritizationFees,
  GetTokenAccountsByOwner,
  RpcError,
  TokenMetadataState,
  TransferFeeConfigState,
  type ParsedTokenAccount,
} from "./schemas";

export const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export type TransferFeeSetting = { epoch: number; bps: number; maxFee: bigint };
export type MintFacts = {
  mint: string;
  program: "spl_token" | "token_2022";
  decimals: number;
  /** Null for the example basket's fixed facts (src/engine/example-basket.ts), which do not need it. */
  supply: bigint | null;
  /** Token-2022 transfer-fee extension: both settings; the active one depends on the epoch. Null when absent. */
  transferFee: { older: TransferFeeSetting; newer: TransferFeeSetting } | null;
  /** False when the mint has a transfer-fee extension we could not read: the fee is then unknown, never 0. */
  transferFeeReadable: boolean;
  /** Name and symbol from the Token-2022 metadata extension, when the mint carries one. */
  metadata: { name: string; symbol: string } | null;
  freezeAuthority: boolean;
  mintAuthority: boolean;
};

/** The transfer fee in force at `epoch` (the newer setting takes over at its epoch). */
export function activeTransferFee(f: MintFacts["transferFee"], epoch: number): { bps: number; maxFee: bigint } {
  if (!f) return { bps: 0, maxFee: 0n };
  const s = epoch >= f.newer.epoch ? f.newer : f.older;
  return { bps: s.bps, maxFee: s.maxFee };
}

/**
 * A mint's transfer fee in force now: none for a mint without the extension, null when the extension or the epoch
 * could not be read (unknown, never 0).
 */
export function transferInForce(facts: MintFacts, epoch: CallResult<number>): { bps: number; maxFee: bigint } | null {
  if (!facts.transferFeeReadable) return null;
  if (facts.transferFee === null) return { bps: 0, maxFee: 0n };
  return epoch.ok ? activeTransferFee(facts.transferFee, epoch.value) : null;
}

export type NetworkFee = { baseLamports: number; priorityMicroLamportsPerCu: number; perSaleLamports: number };

/**
 * What an address is on chain, as far as a wallet report cares: a token mint, a token account, or anything else (a
 * wallet, a program, or no account yet).
 */
export type AccountKind = "mint" | "token_account" | "other";

/** Both token programs' sizes: a mint without extensions, a token account, a multisig. */
const MINT_SIZE = 82;
const TOKEN_ACCOUNT_SIZE = 165;
const MULTISIG_SIZE = 355;

/**
 * The kind of an account from its owner, its size and the byte at offset 165 (the slice asked for). A token program
 * owns mints, token accounts and multisigs: an 82-byte account is a mint and a 165-byte one a token account (both
 * programs); a longer Token-2022 account says which it is in the byte right after the 165 bytes (1 mint, 2 account).
 * Without the size (an RPC that does not send `space`) it is `other`: read as a wallet, as before.
 */
export function accountKindOf(a: { owner: string; space?: number; data: [string, string] } | null): AccountKind {
  if (!a || (a.owner !== SPL_TOKEN_PROGRAM && a.owner !== TOKEN_2022_PROGRAM) || a.space === undefined) return "other";
  if (a.space === MINT_SIZE) return "mint";
  if (a.space === TOKEN_ACCOUNT_SIZE) return "token_account";
  if (a.space <= TOKEN_ACCOUNT_SIZE || a.space === MULTISIG_SIZE) return "other";
  const type = Buffer.from(a.data[0], "base64")[0];
  return type === 1 ? "mint" : type === 2 ? "token_account" : "other";
}

const MINT_TTL = 3_600_000;
const EPOCH_TTL = 600_000;
const FEE_TTL = 60_000;

export class SolanaRpc {
  private readonly mints: TtlCache<MintFacts | null>;
  private readonly epochCache: TtlCache<number>;
  private readonly feeCache: TtlCache<NetworkFee>;
  private readonly kinds: TtlCache<AccountKind>;

  constructor(private readonly ctx: EngineContext) {
    this.mints = new TtlCache(MINT_TTL, ctx.now, 20_000);
    this.kinds = new TtlCache(MINT_TTL, ctx.now, 20_000);
    this.epochCache = new TtlCache(EPOCH_TTL, ctx.now, 2);
    this.feeCache = new TtlCache(FEE_TTL, ctx.now, 2);
  }

  private call<S extends z.ZodType>(
    method: string,
    params: unknown[],
    schema: S,
    opts: { deadline?: number; timeoutMs?: number; budget?: Budget | null } = {},
  ): Promise<CallResult<z.infer<S>>> {
    const { ctx } = this;
    const shared = [ctx.limiters.rpcMethod(method), ctx.limiters.rpcGlobal];
    return callUpstream(ctx, {
      source: "solana_rpc",
      url: ctx.config.rpcUrl,
      init: {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      },
      // A budget (the watcher's share) goes first, then the shared limits, at the budget's lower priority.
      limiters: opts.budget ? [opts.budget.rpcMethod(method), ...shared] : shared,
      priority: opts.budget?.priority,
      deadline: opts.deadline,
      timeoutMs: opts.timeoutMs ?? 15_000,
      accept: (status, body) => {
        if (status !== 200) return { ok: false, error: "http_error", message: `The RPC answered ${status}.` };
        const err = RpcError.safeParse(body);
        if (err.success) return { ok: false, error: "http_error", message: `The RPC refused ${method}.` };
        const p = schema.safeParse(body);
        return p.success
          ? { ok: true, value: p.data }
          : { ok: false, error: "bad_response", message: `The RPC answer to ${method} had an unexpected shape.` };
      },
    });
  }

  async balance(owner: string, deadline?: number, budget?: Budget | null): Promise<CallResult<number>> {
    const r = await this.call("getBalance", [owner, { commitment: "confirmed" }], GetBalance, { deadline, budget });
    return r.ok ? { ...r, value: r.value.result.value } : r;
  }

  async tokenAccounts(
    owner: string,
    programId: string,
    deadline?: number,
    budget?: Budget | null,
  ): Promise<CallResult<ParsedTokenAccount[]>> {
    const r = await this.call(
      "getTokenAccountsByOwner",
      [owner, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }],
      GetTokenAccountsByOwner,
      {
        deadline,
        timeoutMs: 20_000,
        budget,
      },
    );
    return r.ok ? { ...r, value: r.value.result.value } : r;
  }

  /**
   * Whether an address is a token mint (or a token account) rather than a wallet: one getMultipleAccounts with a
   * one-byte slice, so the answer is small whatever the account holds. Cached for an hour per address.
   */
  async accountKind(address: string, deadline?: number, budget?: Budget | null): Promise<CallResult<AccountKind>> {
    const hit = this.kinds.fresh(address);
    if (hit) return { ok: true, value: hit.value, at: hit.at, ms: 0 };
    const r = await this.call(
      "getMultipleAccounts",
      [
        [address],
        { encoding: "base64", dataSlice: { offset: TOKEN_ACCOUNT_SIZE, length: 1 }, commitment: "confirmed" },
      ],
      GetAccountKinds,
      { deadline, budget },
    );
    if (!r.ok) return r;
    const kind = accountKindOf(r.value.result.value[0] ?? null);
    this.kinds.set(address, kind, r.at);
    return { ...r, value: kind };
  }

  async epoch(deadline?: number, budget?: Budget | null): Promise<CallResult<number>> {
    const hit = this.epochCache.fresh("e");
    if (hit) return { ok: true, value: hit.value, at: hit.at, ms: 0 };
    const r = await this.epochCache
      .coalesce("e", async () => {
        const x = await this.call("getEpochInfo", [{ commitment: "confirmed" }], GetEpochInfo, { deadline, budget });
        if (!x.ok) throw x;
        return x.value.result.epoch;
      })
      .then(
        (value) => ({ ok: true as const, value, at: this.ctx.now(), ms: 0 }),
        (e: CallResult<number>) => e,
      );
    if (r.ok) this.epochCache.set("e", r.value);
    return r;
  }

  /**
   * Facts for many mints (cached for an hour each; up to 100 per call). A mint that does not exist or is not owned
   * by a token program maps to null.
   */
  async mintFacts(
    mints: string[],
    deadline?: number,
    budget?: Budget | null,
  ): Promise<CallResult<Map<string, MintFacts | null>>> {
    const out = new Map<string, MintFacts | null>();
    const missing: string[] = [];
    for (const m of new Set(mints)) {
      const hit = this.mints.fresh(m);
      if (hit) out.set(m, hit.value);
      else missing.push(m);
    }
    let at = this.ctx.now();
    for (let i = 0; i < missing.length; i += 100) {
      const batch = missing.slice(i, i + 100);
      const key = batch.join(",");
      let r: CallResult<z.infer<typeof GetMultipleMints>>;
      try {
        r = await this.mints
          .coalesce(`batch:${key}`, async () => {
            const x = await this.call(
              "getMultipleAccounts",
              [batch, { encoding: "jsonParsed", commitment: "confirmed" }],
              GetMultipleMints,
              { deadline, budget },
            );
            if (!x.ok) throw x;
            batch.forEach((m, j) => this.mints.set(m, parseMint(m, x.value.result.value[j] ?? null)));
            return null;
          })
          .then(() => ({ ok: true as const, value: null as never, at: this.ctx.now(), ms: 0 }));
      } catch (e) {
        r = e as CallResult<never>;
      }
      if (!r.ok) {
        // Serve hour-old facts if we have them: decimals and programs do not change.
        let all = true;
        for (const m of batch) {
          const old = this.mints.lastGood(m, MINT_TTL * 24);
          if (old) out.set(m, old.value);
          else all = false;
        }
        if (!all) return r;
        continue;
      }
      at = r.at;
      for (const m of batch) out.set(m, this.mints.fresh(m)?.value ?? null);
    }
    return { ok: true, value: out, at, ms: 0 };
  }

  /**
   * Live network fee per sale: the base fee for a one-signature message (getFeeForMessage) plus the median recent
   * priority fee (getRecentPrioritizationFees, micro-lamports per compute unit) times SALE_COMPUTE_UNITS_ASSUMED.
   */
  async networkFee(deadline?: number): Promise<CallResult<NetworkFee>> {
    const hit = this.feeCache.fresh("f");
    if (hit) return { ok: true, value: hit.value, at: hit.at, ms: 0 };
    try {
      const value = await this.feeCache.coalesce("f", async () => {
        const [bh, pf] = await Promise.all([
          this.call("getLatestBlockhash", [{ commitment: "confirmed" }], GetLatestBlockhash, { deadline }),
          this.call("getRecentPrioritizationFees", [[]], GetRecentPrioritizationFees, { deadline }),
        ]);
        if (!bh.ok) throw bh;
        if (!pf.ok) throw pf;
        const fee = await this.call(
          "getFeeForMessage",
          [oneSignerMessage(bh.value.result.value.blockhash), { commitment: "confirmed" }],
          GetFeeForMessage,
          { deadline },
        );
        if (!fee.ok) throw fee;
        const base = fee.value.result.value;
        if (base === null)
          throw {
            ok: false,
            error: "bad_response",
            message: "The RPC could not price the fee message.",
            at: this.ctx.now(),
            status: null,
            retryAfterMs: null,
          };
        const fees = pf.value.result.map((x) => x.prioritizationFee).sort((a, b) => a - b);
        const median = fees.length ? fees[Math.floor(fees.length / 2)]! : 0;
        const nf: NetworkFee = {
          baseLamports: base,
          priorityMicroLamportsPerCu: median,
          perSaleLamports: base + Math.ceil((median * SALE_COMPUTE_UNITS_ASSUMED) / 1_000_000),
        };
        this.feeCache.set("f", nf);
        return nf;
      });
      return { ok: true, value, at: this.feeCache.fresh("f")?.at ?? this.ctx.now(), ms: 0 };
    } catch (e) {
      return e as CallResult<NetworkFee>;
    }
  }
}

/**
 * A legacy message with one signer and no instructions, for getFeeForMessage: the base fee depends only on the
 * number of signatures. The signer is the all-zero key (nobody's wallet).
 */
export function oneSignerMessage(blockhash: string): string {
  const bytes = new Uint8Array(3 + 1 + 32 + 32 + 1);
  bytes.set([1, 0, 0], 0); // 1 required signature, 0 read-only signed, 0 read-only unsigned
  bytes[3] = 1; // one account key
  bytes.set(new Uint8Array(32), 4); // the all-zero key
  bytes.set(bs58.decode(blockhash), 36);
  bytes[68] = 0; // no instructions
  return Buffer.from(bytes).toString("base64");
}

/** Mint facts from a jsonParsed account (null when it is not a mint of either token program). */
export function parseMint(
  mint: string,
  acct: z.infer<typeof GetMultipleMints>["result"]["value"][number],
): MintFacts | null {
  if (!acct || Array.isArray(acct.data)) return null;
  const program =
    acct.owner === SPL_TOKEN_PROGRAM ? "spl_token" : acct.owner === TOKEN_2022_PROGRAM ? "token_2022" : null;
  if (!program || acct.data.parsed.type !== "mint") return null;
  const info = acct.data.parsed.info;
  let transferFee: MintFacts["transferFee"] = null;
  let transferFeeReadable = true;
  let metadata: MintFacts["metadata"] = null;
  for (const ext of info.extensions ?? []) {
    if (ext.extension === "transferFeeConfig") {
      const s = TransferFeeConfigState.safeParse(ext.state);
      if (s.success) {
        const conv = (x: {
          epoch: number;
          maximumFee: number | string;
          transferFeeBasisPoints: number;
        }): TransferFeeSetting => ({
          epoch: x.epoch,
          bps: x.transferFeeBasisPoints,
          maxFee: BigInt(typeof x.maximumFee === "string" ? parseRaw(x.maximumFee) : Math.trunc(x.maximumFee)),
        });
        transferFee = { older: conv(s.data.olderTransferFee), newer: conv(s.data.newerTransferFee) };
      } else transferFeeReadable = false;
    } else if (ext.extension === "tokenMetadata") {
      const s = TokenMetadataState.safeParse(ext.state);
      if (s.success)
        metadata = { name: s.data.name.replace(/\0/g, "").trim(), symbol: s.data.symbol.replace(/\0/g, "").trim() };
    }
  }
  return {
    mint,
    program,
    decimals: info.decimals,
    supply: parseRaw(info.supply),
    transferFee,
    transferFeeReadable,
    metadata,
    freezeAuthority: !!info.freezeAuthority,
    mintAuthority: !!info.mintAuthority,
  };
}

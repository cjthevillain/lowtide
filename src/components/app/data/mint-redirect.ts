/**
 * A token address pasted (or linked) as a wallet: the API answers 422 `not_a_wallet` with `isMint`, and the page sends
 * the visitor to Check with that token instead (/check?mint=), replacing the wallet URL in the history. Check says why
 * on that visit only (mintRedirectedTo).
 */
import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { LoadError } from "./api";
import { forgetWalletInView } from "./session";

/** The load failed because the address is a token mint, not a wallet. */
export const isMintAsWallet = (error: LoadError | null | undefined): boolean =>
  !!error && error.kind === "api" && error.error.code === "not_a_wallet" && error.error.isMint;

/** The token the last redirect sent to Check, until Check has shown its note (in this tab, never on the server). */
let redirected: string | null = null;

/** The token Check was just sent to from a wallet URL, if any: Check shows its note for it on that visit. */
export const mintRedirectedTo = (): string | null => redirected;

/** A wallet field found a token address and opens Check with it: Check says why, as after a redirect. */
export function markMintRedirect(mint: string) {
  redirected = mint;
}

/** Check has picked up the redirect: a later visit to the same token is an ordinary one. */
export function clearMintRedirect() {
  redirected = null;
}

/** Sends the visitor to Check for `address` once a load says it is a token mint. True from then on (show no error). */
export function useMintRedirect(address: string, error: LoadError | null | undefined): boolean {
  const navigate = useNavigate();
  const mint = isMintAsWallet(error);
  useEffect(() => {
    if (!mint) return;
    forgetWalletInView(address);
    redirected = address;
    void navigate({ to: "/check", search: { mint: address }, replace: true });
  }, [mint, address, navigate]);
  return mint;
}

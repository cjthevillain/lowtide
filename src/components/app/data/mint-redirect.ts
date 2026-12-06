/**
 * A token address pasted (or linked) as a wallet: the API answers 422 `not_a_wallet` with `isMint`, and the page sends
 * the visitor to Check with that token instead (/check?mint=), replacing the wallet URL in the history.
 */
import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { LoadError } from "./api";
import { forgetWalletInView } from "./session";

/** The load failed because the address is a token mint, not a wallet. */
export const isMintAsWallet = (error: LoadError | null | undefined): boolean =>
  !!error && error.kind === "api" && error.error.code === "not_a_wallet" && error.error.isMint;

/** Sends the visitor to Check for `address` once a load says it is a token mint. True from then on (show no error). */
export function useMintRedirect(address: string, error: LoadError | null | undefined): boolean {
  const navigate = useNavigate();
  const mint = isMintAsWallet(error);
  useEffect(() => {
    if (!mint) return;
    forgetWalletInView(address);
    void navigate({ to: "/check", search: { mint: address }, replace: true });
  }, [mint, address, navigate]);
  return mint;
}

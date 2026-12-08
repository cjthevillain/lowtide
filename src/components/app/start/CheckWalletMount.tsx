/**
 * Mounted once, in the root document, so the landing, the app and the How and share pages can all open Check a wallet
 * (check-wallet.ts). Nothing is drawn until the first opening; from then on the dialog stays mounted. A move to another
 * page (an example card, a pasted address) closes it.
 */
import { Suspense, useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { CheckWalletDialog, closeCheckWallet, useCheckWalletOpen } from "../check-wallet";
import { useMountedOnce } from "../ui/lazy";

export function CheckWalletMount() {
  const open = useCheckWalletOpen();
  const mounted = useMountedOnce(open);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const last = useRef(path);
  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    closeCheckWallet();
  }, [path]);
  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <CheckWalletDialog open={open} onClose={closeCheckWallet} />
    </Suspense>
  );
}

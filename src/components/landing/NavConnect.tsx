/**
 * The nav's "Connect wallet": the app's real connect sheet. Nothing of it is in the landing's first load: the first
 * tap loads the light connect module, which loads the wallet code (pointing at the button starts that early). Once a
 * wallet connects, its report opens. Connecting reads the address only.
 */
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";

const loadConnect = () => import("@/components/app/wallet/connect");

export function NavConnect({
  className = "sg-btn sg-btn-ink",
  srClass = "sg-sr",
  testId = "nav-connect",
}: {
  className?: string;
  srClass?: string;
  testId?: string;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = async () => {
    setBusy(true);
    setFailed(false);
    const ok = await loadConnect().then(
      (m) =>
        m.openConnect({
          onConnected: (address) => void navigate({ to: "/w/$address", params: { address } }),
          onPasteInstead: () => void navigate({ to: "/w" }),
        }),
      () => false,
    );
    setBusy(false);
    setFailed(!ok);
  };
  return (
    <>
      <button
        type="button"
        className={className}
        aria-busy={busy || undefined}
        onClick={() => void open()}
        onPointerEnter={() => void loadConnect()}
        onFocus={() => void loadConnect()}
        data-testid={testId}
      >
        {failed ? "Try again" : "Connect wallet"}
      </button>
      <p role="status" className={srClass}>
        {failed ? "Wallets did not load. Check the connection and try again." : ""}
      </p>
    </>
  );
}

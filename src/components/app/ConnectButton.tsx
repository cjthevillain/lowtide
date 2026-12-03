/**
 * "Connect wallet": the button the start page, the sidebar and the sell sheet use, and the landing nav can import.
 * It carries no wallet code: the first tap loads it (see wallet/connect.ts). Once a wallet connects, the default is to
 * open that wallet's report. Connecting reads the address only.
 */
import { useNavigate } from "@tanstack/react-router";
import { Icon } from "@/components/Icon";
import { openConnect, useConnectState } from "./wallet/connect";
import { Spinner, buttonClass, type ButtonVariant } from "./ui/primitives";

export function ConnectWalletButton({
  label = "Connect wallet",
  variant = "secondary",
  size = "control",
  className = "",
  icon = true,
  onConnected,
}: {
  label?: string;
  variant?: ButtonVariant;
  size?: "control" | "chip";
  className?: string;
  icon?: boolean;
  /** Override what happens after connecting (default: open the wallet report). */
  onConnected?: (address: string) => void;
}) {
  const navigate = useNavigate();
  const { loading, failed } = useConnectState();
  return (
    <>
      <button
        type="button"
        className={buttonClass(variant, size, className)}
        aria-busy={loading || undefined}
        onClick={() =>
          void openConnect({
            onConnected: onConnected ?? ((address) => void navigate({ to: "/w/$address", params: { address } })),
            onPasteInstead: () => void navigate({ to: "/w" }),
          })
        }
      >
        {loading ? <Spinner size={20} /> : icon ? <Icon name="wallet" size={20} /> : null}
        {label}
      </button>
      {failed ? (
        <p role="alert" className="text-footnote text-down">
          Wallets did not load. Check the connection and try again.
        </p>
      ) : null}
    </>
  );
}

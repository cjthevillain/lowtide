/**
 * Check a wallet, in the same sheet as Connect wallet: paste an address (the field takes the focus), or open one of the
 * example baskets, or switch to connecting a wallet. A pasted address or an example closes the sheet and opens the
 * report. Loaded on the first opening (check-wallet.ts); the wallet code behind "Connect a wallet instead" loads only
 * on that tap (wallet/connect.ts).
 */
import { useNavigate } from "@tanstack/react-router";
import { Attribution } from "@/components/Attribution";
import { Icon } from "@/components/Icon";
import { openConnect, useConnectState } from "../wallet/connect";
import { Sheet } from "../ui/Sheet";
import { Spinner } from "../ui/primitives";
import { AddressForm } from "./AddressForm";
import { ExampleCards } from "./ExampleCards";

export default function CheckWalletDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { loading, failed } = useConnectState();
  return (
    <Sheet open={open} onClose={onClose} title="Check a wallet" testId="check-wallet">
      {/* Closed as the report opens, so the focus goes back to the opener first and then on to the new page. */}
      <AddressForm autoFocus onGo={onClose} />
      <ExampleCards onOpen={onClose} />
      <div className="flex flex-col items-center gap-1">
        <button
          type="button"
          aria-busy={loading || undefined}
          onClick={() =>
            void openConnect({ onConnected: (address) => void navigate({ to: "/w/$address", params: { address } }) })
          }
          className="inline-flex min-h-chip items-center gap-2 rounded-pill px-4 text-callout font-semibold text-accent hover:bg-surface-3"
        >
          {loading ? <Spinner size={16} /> : null}
          Connect a wallet instead
        </button>
        {failed ? (
          <p role="alert" className="flex items-start gap-2 text-footnote text-down">
            <Icon name="warning" size={16} className="mt-px shrink-0" />
            Wallets did not load. Check the connection and try again.
          </p>
        ) : null}
      </div>
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="text-footnote text-fg-2">Read-only, nothing to sign.</p>
        <Attribution className="text-center" />
      </div>
    </Sheet>
  );
}

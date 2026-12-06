/**
 * The wallet menu sheet (loaded on the chip's first tap): copy the address, check another wallet, connect or disconnect,
 * and show the 3-step guide again (on this wallet's page: from a token page or another screen it goes there first).
 */
import { useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Icon } from "@/components/Icon";
import { MODE_WORD, useWalletMode } from "./wallet-mode";
import { disconnectWallet, openConnect } from "./wallet/connect";
import { askForGuide } from "./guide/state";
import { Sheet } from "./ui/Sheet";
import { WalletAvatar, buttonClass } from "./ui/primitives";

export default function WalletMenuSheet({
  address,
  open,
  onClose,
}: {
  address: string;
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const mode = useWalletMode(address);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={mode === "example" ? "Example basket" : "Wallet"}
      sub={mode === "example" ? "Real tokens with example amounts." : MODE_WORD[mode]}
      testId="wallet-menu"
    >
      {mode !== "example" ? (
        <div className="flex items-center gap-3 rounded-tile bg-surface-1 p-4">
          <WalletAvatar />
          <p className="min-w-0 flex-1 break-all text-footnote text-fg-1">{address}</p>
          <button
            type="button"
            onClick={copy}
            className={buttonClass("secondary", "chip", "shrink-0")}
            aria-label="Copy address"
          >
            <Icon name={copied ? "done" : "copy"} size={18} />
            <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          className={buttonClass("secondary", "control", "w-full")}
          onClick={() => {
            onClose();
            void navigate({ to: "/w" });
          }}
        >
          Check another wallet
        </button>
        {mode === "connected" ? (
          <button
            type="button"
            className={buttonClass("ghost", "control", "w-full")}
            onClick={() => {
              disconnectWallet();
              onClose();
            }}
          >
            Disconnect
          </button>
        ) : (
          <button
            type="button"
            className={buttonClass("ghost", "control", "w-full")}
            onClick={() => {
              onClose();
              void openConnect({
                onConnected: (a) => void navigate({ to: "/w/$address", params: { address: a } }),
                onPasteInstead: () => void navigate({ to: "/w" }),
              });
            }}
          >
            <Icon name="wallet" size={20} />
            Connect wallet
          </button>
        )}
        <hr className="border-hairline" />
        <button
          type="button"
          className="flex min-h-control w-full items-center justify-center gap-2 rounded-pill px-6 text-body font-medium text-fg-2 hover:bg-surface-3"
          onClick={() => {
            onClose();
            askForGuide(address);
            if (path !== `/w/${address}`) void navigate({ to: "/w/$address", params: { address } });
          }}
        >
          <Icon name="info" size={20} />
          Show the 3-step guide
        </button>
      </div>
    </Sheet>
  );
}

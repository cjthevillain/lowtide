/**
 * Start (/w): paste an address or connect a wallet, or open the labelled example basket. The Wallet tab lands here
 * when no wallet is open yet.
 */
import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/shell/Logo";
import { ConnectWalletButton } from "@/components/app/ConnectButton";
import { AddressForm } from "@/components/app/start/AddressForm";
import { ProtectSheet } from "@/components/app/sheets/ProtectSheet";

export const Route = createFileRoute("/_app/w/")({
  head: () => ({ meta: [{ title: "Check a wallet · Lowtide" }] }),
  component: StartPage,
});

function StartPage() {
  const [protect, setProtect] = useState(false);
  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col lg:pt-12">
      <div className="flex h-14 items-center px-2 lg:hidden">
        <Logo height={28} />
      </div>
      <header className="flex flex-col gap-2 px-2 pb-8 pt-12 lg:pt-0">
        <h1 className="text-title text-fg-1">What’s your wallet really worth?</h1>
        <p className="text-body text-fg-2">
          Paste any Solana address to see what it would really sell for. Read-only, nothing to sign.
        </p>
      </header>

      <div className="flex flex-col gap-3">
        <AddressForm />
        <div className="flex h-5 items-center gap-3" aria-hidden>
          <span className="h-px flex-1 bg-hairline" />
          <span className="text-footnote text-fg-3">or</span>
          <span className="h-px flex-1 bg-hairline" />
        </div>
        <ConnectWalletButton className="w-full" />
        <div className="mt-1 flex flex-col items-center">
          <Link
            to="/w/$address"
            params={{ address: EXAMPLE_ADDRESS }}
            className="inline-flex min-h-chip items-center gap-1.5 rounded-pill px-4 text-callout font-semibold text-accent hover:bg-surface-2"
          >
            Try an example basket
            <Icon name="arrow" size={16} />
          </Link>
          <button
            type="button"
            onClick={() => setProtect(true)}
            className="inline-flex min-h-chip items-center rounded-pill px-4 text-callout font-semibold text-accent hover:bg-surface-2"
          >
            How we protect you
          </button>
        </div>
      </div>

      <footer className="mt-auto flex flex-col items-center gap-2 px-2 pt-12 text-center">
        {/* Dated research, not live data: the wallet sweep of 2 Dec 2026 (40 wallets with priced tokens, median 26.5% real). */}
        <figure className="flex flex-col items-center gap-2" data-testid="research-stat">
          <figcaption className="rounded-pill bg-surface-2 px-3 py-1 text-footnote font-regular text-fg-2">
            Research, 2 Dec 2026 · 40 real wallets
          </figcaption>
          <p className="text-footnote text-fg-2">
            In a sample of 40 recent memecoin buyers’ wallets, the middle wallet was 26.5% real.
          </p>
        </figure>
        <Attribution className="text-center" />
      </footer>
      <ProtectSheet open={protect} onClose={() => setProtect(false)} />
    </div>
  );
}

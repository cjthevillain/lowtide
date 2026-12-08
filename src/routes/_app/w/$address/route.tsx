/**
 * Wallet layout: checks the address once for the report and its token pages.
 * A bad address gets the design's error state; the example basket placeholder is accepted (and labelled by its payload).
 */
import { Outlet, createFileRoute } from "@tanstack/react-router";
import { isWalletAddress } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader, pillButton } from "@/components/PageHeader";
import { openCheckWallet } from "@/components/app/check-wallet";

export const Route = createFileRoute("/_app/w/$address")({
  component: WalletLayout,
});

function WalletLayout() {
  const { address } = Route.useParams();
  if (!isWalletAddress(address)) {
    return (
      <>
        <PageHeader title="Wallet" />
        <EmptyState
          tone="error"
          icon="warning"
          title="That is not a Solana address"
          body="Check it and paste again."
          action={
            <button type="button" onClick={openCheckWallet} aria-haspopup="dialog" className={pillButton}>
              Check another wallet
            </button>
          }
        />
        <Attribution />
      </>
    );
  }
  return <Outlet />;
}

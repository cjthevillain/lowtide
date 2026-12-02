/** Wallet report (If sold now, % real, the gap, holdings, clean-up). Data: GET /api/wallet/$address. */
import { createFileRoute } from "@tanstack/react-router";
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { shortAddress } from "@/lib/format";

export const Route = createFileRoute("/_app/w/$address/")({
  head: ({ params }) => ({ meta: [{ title: `Wallet ${shortAddress(params.address)} · Lowtide` }] }),
  component: WalletReportPage,
});

function WalletReportPage() {
  const { address } = Route.useParams();
  const isExample = address === EXAMPLE_ADDRESS;
  return (
    <>
      <PageHeader title={isExample ? "Example basket" : "Wallet"} sub={isExample ? "Real tokens, labelled as an example." : shortAddress(address)} />
      <EmptyState
        icon="wallet"
        title="If sold now"
        body="What this wallet would really pay out, token by token, shows here once the report is ready."
      />
      <Attribution />
    </>
  );
}

/** Check before you buy: a round trip (buy, then sell straight back). Data: GET /api/check?mint=&usd= */
import { createFileRoute } from "@tanstack/react-router";
import { ROUND_TRIP_ASSUMPTION_TEXT } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";

export const Route = createFileRoute("/_app/check")({
  head: () => ({ meta: [{ title: "Check before you buy · Lowtide" }] }),
  component: CheckPage,
});

function CheckPage() {
  return (
    <>
      <PageHeader title="Check before you buy" sub={`See how much comes back if you buy a token and sell it straight back, ${ROUND_TRIP_ASSUMPTION_TEXT}.`} />
      <EmptyState icon="check" title="Pick a token to check" body="Paste a token address and an amount. Both quotes are live, nothing is bought or signed." />
      <Attribution note="Buy and sell quotes: Jupiter" quotes={false} />
    </>
  );
}

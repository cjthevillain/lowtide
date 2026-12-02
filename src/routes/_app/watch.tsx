/** Watch: alerts when the pools of a watched wallet change. */
import { createFileRoute } from "@tanstack/react-router";
import { Attribution } from "@/components/Attribution";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";

export const Route = createFileRoute("/_app/watch")({
  head: () => ({ meta: [{ title: "Watch · Lowtide" }] }),
  component: WatchPage,
});

function WatchPage() {
  return (
    <>
      <PageHeader title="Watch" sub="We tell you when a pool you hold empties, drops or gets buyers again." />
      <EmptyState icon="watch" title="No wallet watched yet" body="Open a wallet and turn on Watch to get alerts on this device." />
      <Attribution quotes={false} />
    </>
  );
}

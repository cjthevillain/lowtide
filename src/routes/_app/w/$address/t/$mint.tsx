/** Token detail (exit-door curve, tiles, What we see, AI line). Data: GET /api/token/$mint?address=... */
import { Link, createFileRoute } from "@tanstack/react-router";
import { isSolanaAddress } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader, pillButton } from "@/components/PageHeader";
import { shortAddress } from "@/lib/format";

export const Route = createFileRoute("/_app/w/$address/t/$mint")({
  head: ({ params }) => ({ meta: [{ title: `Token ${shortAddress(params.mint)} · Lowtide` }] }),
  component: TokenPage,
});

function TokenPage() {
  const { address, mint } = Route.useParams();
  const valid = isSolanaAddress(mint);
  return (
    <>
      <PageHeader title="Token" sub={valid ? shortAddress(mint) : undefined} />
      {valid ? (
        <EmptyState
          icon="check"
          title="Token details"
          body="How much of this token sells near the screen price, and what we see in its pool, shows here."
          action={
            <Link to="/w/$address" params={{ address }} className={pillButton}>
              Back to wallet
            </Link>
          }
        />
      ) : (
        <EmptyState tone="error" icon="warning" title="That is not a token address" body="Check the link and try again." />
      )}
      <Attribution />
    </>
  );
}

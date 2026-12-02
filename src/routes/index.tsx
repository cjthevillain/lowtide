/**
 * Landing page placeholder. The live paste-an-address hero, the example basket,
 * the research stat and the rest arrive later; this keeps the route, the title and the credit in place.
 */
import { Link, createFileRoute } from "@tanstack/react-router";
import { Attribution } from "@/components/Attribution";
import { EmptyState } from "@/components/EmptyState";
import { pillButton } from "@/components/PageHeader";
import { Logo } from "@/components/shell/Logo";

export const Route = createFileRoute("/")({
  component: Landing,
});

function Landing() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 lg:px-8">
      <header className="flex h-20 items-center justify-between">
        <Logo />
        <nav aria-label="Site">
          <Link to="/how" className="text-callout font-medium text-fg-2 hover:text-fg-1">
            How we calculate
          </Link>
        </nav>
      </header>
      <main id="main" className="flex flex-1 flex-col gap-8 py-12">
        <div className="max-w-2xl">
          <h1 className="text-title text-fg-1 lg:text-section">What is your wallet really worth?</h1>
          <p className="mt-4 text-body text-fg-2">
            Paste any Solana address and see what your tokens would really pay out if sold now: the price on screen next to live sell quotes, in
            plain English.
          </p>
        </div>
        <EmptyState
          icon="wallet"
          title="The full landing page is on its way"
          body="Paste-an-address, the example basket and how it works arrive here next. Check before you buy works the same way."
          action={
            <Link to="/check" className={pillButton}>
              Check before you buy
            </Link>
          }
        />
      </main>
      <footer className="border-t border-hairline py-6">
        <Attribution />
      </footer>
    </div>
  );
}

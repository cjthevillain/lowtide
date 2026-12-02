import { Link } from "@tanstack/react-router";
import { EmptyState } from "./EmptyState";
import { pillButton } from "./PageHeader";

export function NotFoundPage() {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-12">
      <h1 className="sr-only">Page not found</h1>
      <EmptyState
        icon="info"
        title="This page does not exist"
        body="Check the link, or start again from the home page."
        action={
          <Link to="/" className={pillButton}>
            Go home
          </Link>
        }
      />
    </main>
  );
}

export function ErrorPage() {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-12">
      <h1 className="sr-only">Something went wrong</h1>
      <EmptyState tone="error" icon="warning" title="Something went wrong" body="Reload the page to try again." />
    </main>
  );
}

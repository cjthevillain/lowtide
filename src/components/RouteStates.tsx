/**
 * The pages for a missing page (404) and a failed one. Their shell (SitePage.tsx: the landing's nav and stylesheet)
 * loads only when one shows, so every route's first load stays free of it. If that load itself fails (offline), the
 * same words and ways on show without the shell.
 */
import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import type { SitePageProps } from "./SitePage";

export const NOT_FOUND_TITLE = "Page not found · Lowtide";

function PlainPage({ title, line, children }: SitePageProps) {
  return (
    <main id="main" className="mx-auto flex max-w-md flex-col items-center gap-3 px-6 py-24 text-center">
      <h1 className="text-title font-semibold text-fg-1">{title}</h1>
      <p className="text-callout text-fg-2">{line}</p>
      <div className="flex flex-wrap justify-center gap-3">{children}</div>
    </main>
  );
}

let loaded: ComponentType<SitePageProps> | null = null;
const load = () =>
  import("./SitePage").then(
    (m) => (loaded = m.default),
    () => PlainPage,
  );
const Shell = lazy(() => load().then((c) => ({ default: c })));
// The server has it ready before any request, so its HTML carries the whole page (no streamed swap); the browser
// keeps that HTML while the code loads.
if (import.meta.env.SSR) void load();

function SitePage(props: SitePageProps) {
  const C = loaded ?? Shell;
  return (
    <Suspense fallback={null}>
      <C {...props} />
    </Suspense>
  );
}

export function NotFoundPage() {
  // The server's head already says so; this keeps it when the page is reached inside the app.
  useEffect(() => {
    document.title = NOT_FOUND_TITLE;
  }, []);
  return (
    <SitePage title="Page not found" line="Check the link, or start again from the home page.">
      <a href="/" className="sg-btn sg-btn-ink">
        Go home
      </a>
      <a href={`/w/${EXAMPLE_ADDRESS}`} className="sg-btn sg-btn-line">
        Try the example basket
      </a>
    </SitePage>
  );
}

export function ErrorPage() {
  return (
    <SitePage title="Something went wrong" line="Reload the page to try again.">
      <button type="button" className="sg-btn sg-btn-ink" onClick={() => window.location.reload()}>
        Reload
      </button>
      <a href="/" className="sg-btn sg-btn-line">
        Go home
      </a>
    </SitePage>
  );
}

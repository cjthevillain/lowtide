import { createRouter, defaultParseSearch, defaultStringifySearch } from "@tanstack/react-router";
import { createIsomorphicFn, getGlobalStartContext } from "@tanstack/react-start";
import { routeTree } from "./routeTree.gen";
import { ErrorPage, NotFoundPage } from "./components/RouteStates";

/**
 * The CSP nonce of the response being rendered (server only): the server entry makes one per request and passes it in
 * the request context. The router puts it on every inline script (head scripts, hydration data, streamed parts). In
 * the browser the router reads it back from the page itself (the csp-nonce meta tag), so this is undefined there.
 */
const requestNonce = createIsomorphicFn()
  .server((): string | undefined => {
    try {
      const nonce = (getGlobalStartContext() as { nonce?: unknown } | undefined)?.nonce;
      return typeof nonce === "string" && nonce ? nonce : undefined;
    } catch {
      // Outside a request (no context): no nonce, so no inline script is allowed.
      return undefined;
    }
  })
  .client((): string | undefined => undefined);

/**
 * A share link's leak carries three text parts: t (a token symbol), k (a status letter) and s (a signature), and
 * Check's link carries a token address (mint). The router reads every query value as JSON by default, so a symbol
 * "1000", a signature "1234e56789012345" or an address of digits only ("1111…") would turn into a number and lose its
 * exact text. These are read as the link has them, and written back as they are.
 */
const TEXT_KEYS = new Set(["t", "k", "s", "mint"]);

function parseSearch(str: string): Record<string, unknown> {
  const out: Record<string, unknown> = { ...defaultParseSearch(str) };
  const raw = new URLSearchParams(str.startsWith("?") ? str.slice(1) : str);
  for (const k of TEXT_KEYS) {
    const v = raw.get(k);
    if (v !== null) out[k] = v;
  }
  return out;
}

function stringifySearch(search: Record<string, unknown>): string {
  const parts = Object.entries(search)
    .map(([k, v]) =>
      TEXT_KEYS.has(k) && typeof v === "string"
        ? `${encodeURIComponent(k)}=${encodeURIComponent(v)}`
        : defaultStringifySearch({ [k]: v }).replace(/^\?/, ""),
    )
    .filter(Boolean);
  return parts.length ? `?${parts.join("&")}` : "";
}

export function getRouter() {
  const nonce = requestNonce();
  return createRouter({
    routeTree,
    scrollRestoration: true,
    // Preload a route's code and data when a link is hovered or touched.
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    // A missing page is the site's 404, never drawn inside the app's shell.
    notFoundMode: "root",
    defaultNotFoundComponent: NotFoundPage,
    defaultErrorComponent: ErrorPage,
    parseSearch,
    stringifySearch,
    ...(nonce ? { ssr: { nonce } } : {}),
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

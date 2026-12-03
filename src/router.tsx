import { createRouter } from "@tanstack/react-router";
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

export function getRouter() {
  const nonce = requestNonce();
  return createRouter({
    routeTree,
    scrollRestoration: true,
    // Preload a route's code and data when a link is hovered or touched.
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    defaultNotFoundComponent: NotFoundPage,
    defaultErrorComponent: ErrorPage,
    ...(nonce ? { ssr: { nonce } } : {}),
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

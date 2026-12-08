/**
 * The HTML document: head tags, the stylesheet, the preloaded font. No page chrome here: app pages get theirs from
 * the `_app` layout, the landing page draws its own.
 *
 * Light and dark (src/lib/theme.ts): the theme script is the first thing in the head, with the response's CSP nonce,
 * so the first paint is already in the right theme. It sets data-theme and color-scheme on <html> (hence
 * suppressHydrationWarning there) and owns the theme-color tag, so no route sets one. It runs once, on the server's
 * page only, and then removes itself; useThemeSync keeps the theme right after that.
 *
 * Check a wallet (the paste-an-address dialog) is mounted here once, so every page can open it.
 */
import type { ReactNode } from "react";
import { HeadContent, Outlet, ScriptOnce, Scripts, createRootRoute } from "@tanstack/react-router";
import appCss from "@/styles.css?url";
import geist from "@/assets/fonts-web/geist-subset.woff2?url";
import { CheckWalletMount } from "@/components/app/start/CheckWalletMount";
import { ServiceWorker } from "@/components/pwa/ServiceWorker";
import { NOT_FOUND_TITLE } from "@/components/RouteStates";
import { useRouteFocus } from "@/components/shell/route-focus";
import { useThemeSync } from "@/components/shell/useThemeSync";
import { THEME_HEAD_SCRIPT } from "@/lib/theme";

const SITE_TITLE = "Lowtide: what’s your wallet really worth?";
const DESCRIPTION =
  "A price isn’t a payout. See what each token in a Solana wallet would really sell for now: CoinGecko prices against live Jupiter sell quotes.";

export const Route = createRootRoute({
  head: ({ matches }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "application-name", content: "Lowtide" },
      { name: "apple-mobile-web-app-title", content: "Lowtide" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      // A missing page says so in its tab (the page itself: RouteStates.tsx).
      { title: matches.some((m) => m.status === "notFound" || m._notFound) ? NOT_FOUND_TITLE : SITE_TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Lowtide" },
      { property: "og:title", content: SITE_TITLE },
      { property: "og:description", content: DESCRIPTION },
    ],
    links: [
      { rel: "preload", href: geist, as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.ico?v=3", sizes: "32x32" },
      { rel: "icon", href: "/brand/favicon.svg?v=3", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/brand/apple-touch-icon.png?v=3" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  component: RootComponent,
});

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  useThemeSync();
  useRouteFocus();
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ScriptOnce>{THEME_HEAD_SCRIPT}</ScriptOnce>
        <HeadContent />
      </head>
      <body>
        {children}
        <CheckWalletMount />
        <ServiceWorker />
        <Scripts />
      </body>
    </html>
  );
}

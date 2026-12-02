/**
 * The HTML document: head tags, the stylesheet, the preloaded font. No page chrome here: app pages get theirs from
 * the `_app` layout, the landing page draws its own.
 */
import type { ReactNode } from "react";
import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import appCss from "@/styles.css?url";
import geist from "@/assets/fonts-web/geist-subset.woff2?url";

const SITE_TITLE = "Lowtide: what is your wallet really worth?";
const DESCRIPTION = "Paste any Solana address and see what your tokens would really pay out if sold now: the screen price next to live sell quotes, in plain English.";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#000000" },
      { name: "color-scheme", content: "dark" },
      { title: SITE_TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Lowtide" },
      { property: "og:title", content: SITE_TITLE },
      { property: "og:description", content: DESCRIPTION },
    ],
    links: [
      { rel: "preload", href: geist, as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/brand/favicon.svg", type: "image/svg+xml" },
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
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

/**
 * The landing page. The page itself lives in src/components/landing/; this file adds
 * its head: title, social cards and the Sea glass stylesheet. The landing follows the visitor's light or dark
 * setting, so its colour-scheme and bar colour say so (the app screens keep the root's Midnight values). The dark
 * bar colour is a second theme-color tag rendered by the page (the router keeps one tag per name here).
 * The head also carries the motion switch (sea-motion.ts): a one-line script that adds `lt-motion` to <html> before
 * the first paint, unless the visitor asked for reduced motion. Without it the page simply shows, at rest.
 */
import { createFileRoute } from "@tanstack/react-router";
import seaCss from "@/components/landing/sea.css?url";
import { Landing } from "@/components/landing/Landing";
import { MOTION_HEAD_SCRIPT } from "@/components/landing/sea-motion";
import { siteOrigin } from "@/components/landing/site-origin";

const TITLE = "Lowtide: what is your wallet really worth?";
const DESCRIPTION =
  "Paste any Solana address and see what your tokens would really pay out if sold now: the CoinGecko price next to live Jupiter sell quotes, in plain English.";
const CARD_ALT = "Lowtide. The tide goes out. See what's really there.";

export const Route = createFileRoute("/")({
  loader: () => ({ origin: siteOrigin() }),
  head: ({ loaderData }) => {
    const origin = loaderData?.origin ?? "";
    const image = `${origin}/api/og/site`;
    return {
      meta: [
        { title: TITLE },
        { name: "color-scheme", content: "light dark" },
        { name: "theme-color", content: "#FAFAF7", media: "(prefers-color-scheme: light)" },
        { name: "description", content: DESCRIPTION },
        { property: "og:type", content: "website" },
        { property: "og:url", content: `${origin}/` },
        { property: "og:title", content: TITLE },
        { property: "og:description", content: DESCRIPTION },
        { property: "og:image", content: image },
        { property: "og:image:type", content: "image/png" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: CARD_ALT },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: TITLE },
        { name: "twitter:description", content: DESCRIPTION },
        { name: "twitter:image", content: image },
        { name: "twitter:image:alt", content: CARD_ALT },
      ],
      links: [{ rel: "canonical", href: `${origin}/` }, { rel: "stylesheet", href: seaCss }],
      scripts: [{ children: MOTION_HEAD_SCRIPT }],
    };
  },
  component: Landing,
});

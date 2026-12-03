/**
 * The landing page. The page itself lives in src/components/landing/; this file adds
 * its head: title, social cards, the landing stylesheet and the preload for the hero's picture (the largest paint).
 */
import { createFileRoute } from "@tanstack/react-router";
import landingCss from "@/components/landing/landing.css?url";
import { Landing } from "@/components/landing/Landing";
import { siteOrigin } from "@/components/landing/site-origin";
import { heroPreloads } from "@/components/landing/tide-images";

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
      links: [{ rel: "canonical", href: `${origin}/` }, { rel: "stylesheet", href: landingCss }, ...heroPreloads()],
    };
  },
  component: Landing,
});

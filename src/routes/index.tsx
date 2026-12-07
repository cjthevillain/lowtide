/**
 * The landing page. The page itself lives in src/components/landing/; this file adds
 * its head: title, social cards and the Sea glass stylesheet. Its colour-scheme and bar colour (#FAFAF7 light,
 * #0C0D10 dark) come from the root's theme script (src/lib/theme.ts), which follows the same pick as the app.
 * The head also carries the motion switch (sea-motion.ts): a one-line script that adds `lt-motion` to <html> before
 * the first paint, unless the visitor asked for reduced motion. Without it the page simply shows, at rest.
 */
import { createFileRoute } from "@tanstack/react-router";
import seaCss from "@/components/landing/sea.css?url";
import notchCss from "@/components/landing/notch/notch.css?url";
import { Landing } from "@/components/landing/Landing";
import { MOTION_HEAD_SCRIPT } from "@/components/landing/sea-motion";
import { siteOrigin } from "@/components/landing/site-origin";
import { fetchLandingFeatures } from "@/server/fns";

const TITLE = "Lowtide: what’s your wallet really worth?";
const DESCRIPTION =
  "A price isn’t a payout. See what each token in a Solana wallet would really sell for now: CoinGecko prices against live Jupiter sell quotes.";
const CARD_ALT =
  "Lowtide. What’s your wallet really worth? A price isn’t a payout. See what each token would really sell for.";

export const Route = createFileRoute("/")({
  // The "What it does" cards' facts come with the page (the server's cached example answers), not as a request of
  // their own.
  loader: async () => ({ origin: siteOrigin(), features: await fetchLandingFeatures() }),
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
      links: [
        { rel: "canonical", href: `${origin}/` },
        { rel: "stylesheet", href: seaCss },
        { rel: "stylesheet", href: notchCss },
      ],
      scripts: [{ children: MOTION_HEAD_SCRIPT }],
    };
  },
  component: Landing,
});

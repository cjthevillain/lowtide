/**
 * A shared result: "/s/72" shows "My wallet is 72% real." with its share card as the social image. The link holds one
 * whole number from 0 to 100 and nothing else; anything else goes to the landing page.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";
import landingCss from "@/components/landing/landing.css?url";
import { SharePage } from "@/components/landing/SharePage";
import { parseSharePct } from "@/components/landing/share-pct";
import { siteOrigin } from "@/components/landing/site-origin";

const DESCRIPTION = "What’s yours? See what your Solana wallet would really pay out if sold now, token by token. Read-only.";

export const Route = createFileRoute("/s/$pct")({
  beforeLoad: ({ params }) => {
    if (parseSharePct(params.pct) === null) throw redirect({ to: "/" });
  },
  loader: ({ params }) => ({ origin: siteOrigin(), pct: parseSharePct(params.pct) ?? 0 }),
  head: ({ loaderData }) => {
    const origin = loaderData?.origin ?? "";
    const pct = loaderData?.pct ?? 0;
    const title = `My wallet is ${pct}% real · Lowtide`;
    const image = `${origin}/api/og/share/${pct}`;
    const alt = `Lowtide: my wallet is ${pct}% real. What’s yours?`;
    return {
      meta: [
        { title },
        { name: "description", content: DESCRIPTION },
        { name: "robots", content: "noindex" },
        { property: "og:type", content: "website" },
        { property: "og:url", content: `${origin}/s/${pct}` },
        { property: "og:title", content: title },
        { property: "og:description", content: DESCRIPTION },
        { property: "og:image", content: image },
        { property: "og:image:type", content: "image/png" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: alt },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: DESCRIPTION },
        { name: "twitter:image", content: image },
        { name: "twitter:image:alt", content: alt },
      ],
      links: [{ rel: "stylesheet", href: landingCss }],
    };
  },
  component: ShareRoute,
});

function ShareRoute() {
  const { pct } = Route.useLoaderData();
  return <SharePage pct={pct} />;
}

/**
 * A shared result: "/s/72" shows "My wallet is 72% real." with its share card as the social image. The link holds one
 * whole number from 0 to 100 and at most two yes/no marks (the example basket, "≈100"), the same facts as the server's
 * share payload and nothing else; anything else in the number goes to the landing page.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";
import seaCss from "@/components/landing/sea.css?url";
import shareCss from "@/components/landing/share.css?url";
import { SharePage } from "@/components/landing/SharePage";
import { parseShareMarks, parseSharePct, shareHeadline, shareHref } from "@/components/landing/share-pct";
import { siteOrigin } from "@/components/landing/site-origin";

const DESCRIPTION =
  "What’s yours? See what your Solana wallet would really pay out if sold now, token by token. Read-only.";

/**
 * The two marks as the router keeps them: the number 1. The router writes a number back as it is ("example=1"), where
 * the string "1" would go back JSON-quoted ("example=%221%22"), so the address bar keeps the link as it was shared.
 */
type Marks = { example?: 1; about?: 1 };

export const Route = createFileRoute("/s/$pct")({
  // Only the two marks survive, and only as 1; anything else in the query is dropped. Both "example=1" and the older
  // "example=%221%22" read the same (parseShareMarks), and both are written back as "example=1".
  validateSearch: (q: Record<string, unknown>): Marks => {
    const m = parseShareMarks(100, q);
    return { ...(m.example ? { example: 1 as const } : {}), ...(m.about ? { about: 1 as const } : {}) };
  },
  beforeLoad: ({ params }) => {
    if (parseSharePct(params.pct) === null) throw redirect({ to: "/" });
  },
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps }) => {
    const pct = parseSharePct(params.pct) ?? 0;
    return { origin: siteOrigin(), facts: { pct, ...parseShareMarks(pct, deps) } };
  },
  head: ({ loaderData }) => {
    const origin = loaderData?.origin ?? "";
    const facts = loaderData?.facts ?? { pct: 0, example: false, about: false };
    const title = `${shareHeadline(facts).replace(/\.$/, "")} · Lowtide`;
    const image = `${origin}${shareHref(facts, "/api/og/share/")}`;
    const alt = `Lowtide: ${shareHeadline(facts)} What’s yours?`;
    return {
      meta: [
        { title },
        { name: "description", content: DESCRIPTION },
        { name: "robots", content: "noindex" },
        { property: "og:type", content: "website" },
        { property: "og:url", content: `${origin}${shareHref(facts)}` },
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
      links: [
        { rel: "stylesheet", href: seaCss },
        { rel: "stylesheet", href: shareCss },
      ],
    };
  },
  component: ShareRoute,
});

function ShareRoute() {
  const { facts } = Route.useLoaderData();
  return <SharePage facts={facts} />;
}

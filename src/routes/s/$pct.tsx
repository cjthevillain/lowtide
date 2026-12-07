/**
 * A shared result: "/s/72" shows "My wallet is 72% real." with its share card as the social image. The link holds one
 * whole number from 0 to 100, at most two yes/no marks (the example basket, "≈100") and, when the sharer left it on,
 * the biggest leak, signed by the server: the same facts as the server's share payload and nothing else. The server
 * checks the leak's signature; a forged or broken one shows the plain page. Anything else in the number goes to the
 * landing page.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";
import seaCss from "@/components/landing/sea.css?url";
import shareCss from "@/components/landing/share.css?url";
import { SharePage } from "@/components/landing/SharePage";
import {
  parseShareMarks,
  parseSharePct,
  shareHeadline,
  shareHref,
  shareLeakSentence,
  shareSentences,
  type ShareFacts,
} from "@/contracts/client";
import { siteOrigin } from "@/components/landing/site-origin";
import { fetchShareFacts } from "@/server/fns";

const ASK = "See what your Solana wallet would really pay out if sold now, token by token. Read-only.";
const DESCRIPTION = `What’s yours? ${ASK}`;

/**
 * The query as the router keeps it. The two marks are the number 1: the router writes a number back as it is
 * ("example=1"), where the string "1" would go back JSON-quoted ("example=%221%22"), so the address bar keeps the link
 * as it was shared. The leak's parts keep their own form: g and r whole numbers, t, k and s text (the router reads and
 * writes those three as plain text, see router.tsx).
 */
type Search = { example?: 1; about?: 1; t?: string; g?: number; k?: string; r?: number; s?: string };

const text = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : undefined);
const pctNum = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100 ? v : undefined);

export const Route = createFileRoute("/s/$pct")({
  // Only the marks (as 1) and the leak's five parts (in their form) survive; anything else in the query is dropped.
  // Both "example=1" and the older "example=%221%22" read the same (parseShareMarks), and both are written back as
  // "example=1". The leak's facts are only checked on the server (the loader).
  validateSearch: (q: Record<string, unknown>): Search => {
    const m = parseShareMarks(100, q);
    const leak = { t: text(q.t, 14), g: pctNum(q.g), k: text(q.k, 1), r: pctNum(q.r), s: text(q.s, 16) };
    return {
      ...(m.example ? { example: 1 as const } : {}),
      ...(m.about ? { about: 1 as const } : {}),
      ...(leak.s ? Object.fromEntries(Object.entries(leak).filter(([, v]) => v !== undefined)) : {}),
    };
  },
  beforeLoad: ({ params }) => {
    if (parseSharePct(params.pct) === null) throw redirect({ to: "/" });
  },
  loaderDeps: ({ search }) => search,
  loader: async ({ params, deps }) => {
    const pct = parseSharePct(params.pct) ?? 0;
    const plain: ShareFacts = { pct, ...parseShareMarks(pct, deps), leak: null };
    // Only a link with a leak asks the server; a failed check is the plain page, never an error.
    const facts = deps.s ? await fetchShareFacts({ data: { pct, query: deps } }).catch(() => plain) : plain;
    return { origin: siteOrigin(), facts };
  },
  head: ({ loaderData }) => {
    const origin = loaderData?.origin ?? "";
    const facts: ShareFacts = loaderData?.facts ?? { pct: 0, example: false, about: false };
    const title = `${shareHeadline(facts).replace(/\.$/, "")} · Lowtide`;
    const image = `${origin}${shareHref(facts, "/api/og/share/")}`;
    const leak = shareLeakSentence(facts);
    const description = leak ? `${shareHeadline(facts)} ${leak} ${DESCRIPTION}` : DESCRIPTION;
    const alt = `Lowtide: ${shareSentences(facts)} What’s your wallet really worth?`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { name: "robots", content: "noindex" },
        { property: "og:type", content: "website" },
        { property: "og:url", content: `${origin}${shareHref(facts)}` },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:image", content: image },
        { property: "og:image:type", content: "image/png" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: alt },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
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

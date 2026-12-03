/**
 * The share card: one whole-number percentage, 0 to 100, and nothing else (no amounts, no address). Anything else in
 * the URL is a 404, so the card can never carry other text.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createElement } from "react";
import { ShareCard } from "../-render/cards";
import { pngResponse } from "../-render/render";
import { parseSharePct } from "@/components/landing/share-pct";

export const Route = createFileRoute("/api/og/share/$pct")({
  server: {
    handlers: {
      GET: ({ params }) => {
        const pct = parseSharePct(params.pct);
        if (pct === null) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
        return pngResponse(`share-${pct}`, () => createElement(ShareCard, { pct }));
      },
    },
  },
});

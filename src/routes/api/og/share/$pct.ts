/**
 * The share card: one whole-number percentage, 0 to 100, the two marks a share link may carry (`example=1`, `about=1`
 * with 100 for "≈100") and the biggest leak (t, g, k, r, s), drawn only when its signature checks out; nothing else
 * (no amounts, no address). Anything else in the number is a 404 (the API's JSON not_found); a forged or broken leak
 * draws the plain card, never an error.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createElement } from "react";
import { ShareCard } from "../-render/cards";
import { pngResponse } from "../-render/render";
import { parseSharePct } from "@/contracts";
import { leakKey, queryOf, trustedShareFacts } from "@/server/share-facts";
import { apiError } from "@/server/http";

export const Route = createFileRoute("/api/og/share/$pct")({
  server: {
    handlers: {
      GET: ({ params, request }) => {
        const pct = parseSharePct(params.pct);
        if (pct === null)
          return apiError({ code: "not_found", message: "A share card is a whole percentage from 0 to 100." });
        const facts = trustedShareFacts(pct, queryOf(new URL(request.url).searchParams));
        return pngResponse(
          `share-${pct}${facts.example ? "-example" : ""}${facts.about ? "-about" : ""}${leakKey(facts)}`,
          () => createElement(ShareCard, { facts }),
        );
      },
    },
  },
});

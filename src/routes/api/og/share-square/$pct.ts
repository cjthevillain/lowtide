/**
 * The share card, square (1080 x 1080): the same facts as /api/og/share/$pct (one whole percentage, 0 to 100, the
 * `example=1` and `about=1` marks, and the biggest leak only when its signature checks out) and nothing else. Used as
 * the Blink's icon, which clients show square. Anything else in the number is a 404; a bad leak draws the plain card.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createElement } from "react";
import { SQUARE, SquareShareCard } from "../-render/cards";
import { pngResponse } from "../-render/render";
import { parseSharePct } from "@/contracts";
import { leakKey, queryOf, trustedShareFacts } from "@/server/share-facts";
import { apiError } from "@/server/http";

export const Route = createFileRoute("/api/og/share-square/$pct")({
  server: {
    handlers: {
      GET: ({ params, request }) => {
        const pct = parseSharePct(params.pct);
        if (pct === null)
          return apiError({ code: "not_found", message: "A share card is a whole percentage from 0 to 100." });
        const facts = trustedShareFacts(pct, queryOf(new URL(request.url).searchParams));
        return pngResponse(
          `share-square-${pct}${facts.example ? "-example" : ""}${facts.about ? "-about" : ""}${leakKey(facts)}`,
          () => createElement(SquareShareCard, { facts }),
          SQUARE,
        );
      },
    },
  },
});

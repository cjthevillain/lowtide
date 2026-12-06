/**
 * The share card, square (1080 x 1080): the same facts as /api/og/share/$pct (one whole percentage, 0 to 100, and the
 * `example=1` and `about=1` marks) and nothing else. Used as the Blink's icon, which clients show square. Anything else
 * in the number is a 404.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createElement } from "react";
import { SQUARE, SquareShareCard } from "../-render/cards";
import { pngResponse } from "../-render/render";
import { parseShareMarks, parseSharePct } from "@/components/landing/share-pct";
import { apiError } from "@/server/http";

export const Route = createFileRoute("/api/og/share-square/$pct")({
  server: {
    handlers: {
      GET: ({ params, request }) => {
        const pct = parseSharePct(params.pct);
        if (pct === null)
          return apiError({ code: "not_found", message: "A share card is a whole percentage from 0 to 100." });
        const marks = parseShareMarks(pct, Object.fromEntries(new URL(request.url).searchParams));
        const facts = { pct, ...marks };
        return pngResponse(
          `share-square-${pct}${marks.example ? "-example" : ""}${marks.about ? "-about" : ""}`,
          () => createElement(SquareShareCard, { facts }),
          SQUARE,
        );
      },
    },
  },
});

/**
 * The share card: one whole-number percentage, 0 to 100, plus the two marks a share link may carry (`example=1`,
 * `about=1` with 100 for "≈100") and nothing else (no amounts, no address). Anything else in the number is a 404 (the
 * API's JSON not_found), so the card can never carry other text.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createElement } from "react";
import { ShareCard } from "../-render/cards";
import { pngResponse } from "../-render/render";
import { parseShareMarks, parseSharePct } from "@/components/landing/share-pct";
import { apiError } from "@/server/http";

export const Route = createFileRoute("/api/og/share/$pct")({
  server: {
    handlers: {
      GET: ({ params, request }) => {
        const pct = parseSharePct(params.pct);
        if (pct === null)
          return apiError({ code: "not_found", message: "A share card is a whole percentage from 0 to 100." });
        const marks = parseShareMarks(pct, Object.fromEntries(new URL(request.url).searchParams));
        const facts = { pct, ...marks };
        return pngResponse(`share-${pct}${marks.example ? "-example" : ""}${marks.about ? "-about" : ""}`, () =>
          createElement(ShareCard, { facts }),
        );
      },
    },
  },
});

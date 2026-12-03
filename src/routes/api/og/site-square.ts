/** The site card, square (1080 x 1080): the Blink's icon when it shows no shared number. */
import { createFileRoute } from "@tanstack/react-router";
import { createElement } from "react";
import { SQUARE, SquareSiteCard } from "./-render/cards";
import { pngResponse } from "./-render/render";

export const Route = createFileRoute("/api/og/site-square")({
  server: { handlers: { GET: () => pngResponse("site-square", () => createElement(SquareSiteCard), SQUARE) } },
});

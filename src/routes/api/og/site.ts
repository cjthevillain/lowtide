/** The social card for the landing page ("/"): og:image and twitter:image. */
import { createFileRoute } from "@tanstack/react-router";
import { createElement } from "react";
import { SiteCard } from "./-render/cards";
import { pngResponse } from "./-render/render";

export const Route = createFileRoute("/api/og/site")({
  server: { handlers: { GET: () => pngResponse("site", () => createElement(SiteCard)) } },
});

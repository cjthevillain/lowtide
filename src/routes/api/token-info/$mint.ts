import { createFileRoute } from "@tanstack/react-router";
import { getTokenInfo } from "@/server/api";

/** TokenInfo for "Check before you buy": name, symbol, logo, CoinGecko price and a short pool summary. */
export const Route = createFileRoute("/api/token-info/$mint")({
  server: { handlers: { GET: ({ params, request }) => getTokenInfo(params.mint, request) } },
});

import { createFileRoute } from "@tanstack/react-router";
import { getMarketLists } from "@/server/api";

/** MarketLists for Check's starting screen: CoinGecko's Solana trending and new pools, cached 60 s. Read-only. */
export const Route = createFileRoute("/api/market-lists")({
  server: { handlers: { GET: ({ request }) => getMarketLists(request) } },
});

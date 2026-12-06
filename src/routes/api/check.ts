import { createFileRoute } from "@tanstack/react-router";
import { getCheck } from "@/server/api";

/** RoundTripCheck (?mint=...&usd=...). */
export const Route = createFileRoute("/api/check")({
  server: { handlers: { GET: ({ request }) => getCheck(request) } },
});

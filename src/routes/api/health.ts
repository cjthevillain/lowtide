import { createFileRoute } from "@tanstack/react-router";
import { GET } from "@/server/health";

export const Route = createFileRoute("/api/health")({
  server: { handlers: { GET: ({ request }) => GET(request) } },
});

import { createFileRoute } from "@tanstack/react-router";
import { handleConfig } from "@/server/watch/service";

/** WatchConfig: whether push alerts are switched on, the VAPID public key, how often wallets are checked. */
export const Route = createFileRoute("/api/watch/config")({
  server: { handlers: { GET: () => handleConfig() } },
});

import { createFileRoute } from "@tanstack/react-router";
import { actionOptions } from "@/server/actions-http";
import { ACTION_ALLOW, getShareAction } from "@/server/actions";

/** The Blink for a shared result ("/s/72", same marks): "My wallet is 72% real. What's yours?" and two ways to check. */
export const Route = createFileRoute("/api/actions/share/$pct")({
  server: {
    handlers: {
      GET: ({ params, request }) => getShareAction(params.pct, request),
      OPTIONS: () => actionOptions(ACTION_ALLOW.share),
    },
  },
});

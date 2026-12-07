import { createFileRoute } from "@tanstack/react-router";
import { actionOptions } from "@/server/actions-http";
import { ACTION_ALLOW } from "@/server/actions";
import { postShareX } from "@/server/actions-share-x";

/** POST: the X post page for a check's own result (same facts as its share link), for the Blink client to open. */
export const Route = createFileRoute("/api/actions/share-x/$pct")({
  server: {
    handlers: {
      POST: ({ params, request }) => postShareX(params.pct, request),
      OPTIONS: () => actionOptions(ACTION_ALLOW.shareX),
    },
  },
});

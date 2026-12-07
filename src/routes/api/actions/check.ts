import { createFileRoute } from "@tanstack/react-router";
import { actionOptions } from "@/server/actions-http";
import { ACTION_ALLOW, getCheckAction } from "@/server/actions";
import { postCheck } from "@/server/actions-check";

/** GET: the neutral Blink. POST: check the typed address or the connected wallet and answer the result inline. */
export const Route = createFileRoute("/api/actions/check")({
  server: {
    handlers: {
      GET: ({ request }) => getCheckAction(request),
      POST: ({ request }) => postCheck(request),
      OPTIONS: () => actionOptions(ACTION_ALLOW.check),
    },
  },
});

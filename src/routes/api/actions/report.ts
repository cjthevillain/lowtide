import { createFileRoute } from "@tanstack/react-router";
import { actionOptions } from "@/server/actions-http";
import { ACTION_ALLOW } from "@/server/actions";
import { postReport } from "@/server/actions-check";

/** POST: the link to the full report (/w/<address>) for the Blink client to open. */
export const Route = createFileRoute("/api/actions/report")({
  server: {
    handlers: { POST: ({ request }) => postReport(request), OPTIONS: () => actionOptions(ACTION_ALLOW.report) },
  },
});

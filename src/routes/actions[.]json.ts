import { createFileRoute } from "@tanstack/react-router";
import { actionOptions } from "@/server/actions-http";
import { ACTION_ALLOW, getActionsJson } from "@/server/actions";

/** The Blink's rules (Solana Actions): which site pages map to which action API path. CORS for any origin. */
export const Route = createFileRoute("/actions.json")({
  server: { handlers: { GET: () => getActionsJson(), OPTIONS: () => actionOptions(ACTION_ALLOW.actionsJson) } },
});

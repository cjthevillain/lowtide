/** Pathless layout: wraps every app page (wallet, token, check, watch, how) in the app shell. */
import { Outlet, createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/shell/AppShell";

export const Route = createFileRoute("/_app")({
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});

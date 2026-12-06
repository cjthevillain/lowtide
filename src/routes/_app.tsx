/** Pathless layout: wraps every app page (wallet, token, check, watch) in the app shell. How we calculate is a page of its own. */
import { Outlet, createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/shell/AppShell";

export const Route = createFileRoute("/_app")({
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});

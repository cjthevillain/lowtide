/** Watch: push alerts when the pools of a watched wallet change. The page is components/app/watch/WatchPage.tsx. */
import { createFileRoute } from "@tanstack/react-router";
import { WatchPage } from "@/components/app/watch/WatchPage";

export const Route = createFileRoute("/_app/watch")({
  head: () => ({ meta: [{ title: "Watch · Lowtide" }] }),
  component: WatchPage,
});

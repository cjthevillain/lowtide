/**
 * /w with no address is not a page: nobody sees the app before there is a wallet to show. It sends the visit to the
 * landing with Check a wallet open (`?dialog=check`, read once by the landing). The redirect is the server's, so it works
 * without JavaScript too: the landing, with its own ask box.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/w/")({
  beforeLoad: () => {
    throw redirect({ to: "/", search: { dialog: "check" } });
  },
});

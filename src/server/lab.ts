import { createServerFn } from "@tanstack/react-start";

/** The /lab pages are for building and reviewing the UI: on in development, a 404 in production unless LOWTIDE_LAB=1. */
function labAllowed(env: Record<string, string | undefined>): boolean {
  return env.NODE_ENV !== "production" || env.LOWTIDE_LAB === "1";
}

/** Asked by the lab route's loader, on the server, so a production build answers 404 without the flag. */
export const labEnabled = createServerFn({ method: "GET" }).handler(async () => labAllowed(process.env));

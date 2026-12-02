import { createServerFn } from "@tanstack/react-start";
import { labAllowed } from "@/lib/lab-flag";

/** Asked by the lab route's loader, on the server, so a production build answers 404 without the flag. */
export const labEnabled = createServerFn({ method: "GET" }).handler(async () => labAllowed(process.env));

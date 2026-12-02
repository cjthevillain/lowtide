/** The /lab pages are for building and reviewing the UI: on in development, a 404 in production unless LOWTIDE_LAB=1. */
export function labAllowed(env: Record<string, string | undefined>): boolean {
  return env.NODE_ENV !== "production" || env.LOWTIDE_LAB === "1";
}

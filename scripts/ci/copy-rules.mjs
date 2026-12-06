// Words that must not appear in copy shown to people: the forbidden-strings check (source) and the live smoke test
// (served pages and API copy) both use these.
export const COPY = [
  [/\b(un)?safe(ly|ty|r|st)?\b/i, '"safe" in UI copy (say "protect")'],
  [/\b(buy|sell) now\b/i, 'advice words ("buy now" / "sell now")'],
  [/\byou should\b|\bwe recommend\b|\bwe suggest\b/i, "advice words"],
  [/\bguarantee[ds]?\b|\brisk[- ]free\b|\bcan'?t lose\b|\bto the moon\b/i, "promise words"],
  [/\bReal Value\b/, "old product name"],
];

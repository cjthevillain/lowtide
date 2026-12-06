// The content rules of the secret scan (secret-scan.mjs), in their own module so a unit test can check them
// (secret-rules.test.ts builds its made-up keys at run time, so no key-shaped text sits in the repository).
const B58 = "[1-9A-HJ-NP-Za-km-z]";

export const SECRET_RULES = [
  // CoinGecko keys, Pro or Demo (the free plan's keys start with CG- too), however they are written down: the bare key,
  // the key header (x-cg-pro-api-key / x-cg-demo-api-key), the query-string form and the env names with a value.
  ["CoinGecko API key (Pro or Demo)", /\bCG-[A-Za-z0-9]{16,}\b/],
  ["CoinGecko key header with a value", /x-cg-(?:pro|demo)-api-key['"]?\s*[:=]\s*['"]?[A-Za-z0-9-]{10,}/i],
  ["CoinGecko key in a query string", /[?&]x_cg_(?:pro|demo)_api_key=[A-Za-z0-9-]{8,}/i],
  ["CoinGecko key variable with a value", /\bCOINGECKO_(?:PRO|DEMO)_API_KEY\s*[:=]\s*['"]?[A-Za-z0-9-]{12,}/],
  ["private key block", /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  [
    "base58 64-byte keypair (87-88 chars)",
    new RegExp(`(?<![1-9A-HJ-NP-Za-km-z])${B58}{86,88}(?![1-9A-HJ-NP-Za-km-z])`),
  ],
  ["Solana keypair JSON (array of 64 bytes)", /\[\s*(?:\d{1,3}\s*,\s*){63}\d{1,3}\s*\]/],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ["RPC URL with an api key", /https?:\/\/[^\s'"]*[?&](?:api[-_]?key|apikey|key)=[A-Za-z0-9-]{12,}/i],
  ["generic secret assignment", /(?:api[_-]?key|secret|token|passwd|password)\s*[:=]\s*['"][A-Za-z0-9_-]{24,}['"]/i],
];

/** The names of the rules a line breaks (none for a line marked `secret-scan: allow`, which is for PUBLIC values only). */
export function secretRulesBroken(line) {
  if (line.includes("secret-scan: allow")) return [];
  return SECRET_RULES.filter(([, re]) => re.test(line)).map(([name]) => name);
}

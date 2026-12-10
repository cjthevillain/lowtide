/**
 * Smoke test for a RUNNING Lowtide server: read-only GETs that check every API answer against the zod contracts and
 * every page against the hard rules (CoinGecko credit, no advice words, no "safe", real 404s, security headers).
 *
 *   npm run smoke:live                          builds nothing; starts .output on a free port 4310-4314, stops it by PID
 *   npm run smoke:live -- http://127.0.0.1:4311 a server you started
 *   npm run smoke:live -- https://preview.example   a private preview (GET only, about 20 requests)
 *
 * Env: SMOKE_BASIC_AUTH="user:password" for a gated preview. Never sends a POST, never prints a key. Exit 1 on failure.
 * Data routes answer a valid 200 payload, or with live data off (the default local run) a contract-valid 503. When the
 * example basket answers 200 the test follows it: polls a partial report to the end (same snapshot id throughout),
 * opens one token page in the same snapshot and runs one round trip. Token info is asked for JUP. A video under /media/ is
 * asked for its first 100 bytes (a 206 shows the server answers byte ranges). The Blink: actions.json, one shared result's
 * action and its square icon (GETs only: its checks are POSTs). The landing page is checked for the Sea glass page (its
 * heading, the theme script that sets light or dark before the first paint, the example basket link). About 36 GETs in all.
 */
import {
  ACTION_VERSION,
  ActionGetResponse,
  ActionsJson,
  API_ERROR_STATUS,
  ApiErrorBody,
  Health,
  RoundTripCheck,
  SharePayload,
  SOLANA_MAINNET_CAIP2,
  TokenDetail,
  TokenInfo,
  WalletReport,
} from "../src/contracts";
import { COINGECKO_API_URL, COINGECKO_ATTRIBUTION_TEXT, EXAMPLE_ADDRESS } from "../src/contracts/constants";
import { mediaUrl } from "../src/contracts/media";
import testWallet from "../src/contracts/test-wallet.json" with { type: "json" };
// @ts-expect-error plain .mjs helper without types
import { COPY } from "./ci/copy-rules.mjs";
// @ts-expect-error plain .mjs helper without types
import { ciServerEnv } from "./ci/config.mjs";
// @ts-expect-error plain .mjs helper without types
import { freePort, startServer, waitForUrl } from "./ci/lib.mjs";

const TEST_WALLET = testWallet.address; // generated test key, not a wallet
const JUP_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const copyRules = COPY as [RegExp, string][];

let base = (process.argv[2] || process.env.SMOKE_URL || "").replace(/\/+$/, "");
let server: { stop: () => Promise<void> } | null = null;
if (!base) {
  const port: number = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = startServer(port, ciServerEnv);
  await waitForUrl(base + "/api/health");
} else if (!/^https?:\/\//.test(base)) {
  console.error("Usage: npm run smoke:live [-- <baseUrl>]");
  process.exit(2);
}
const auth: Record<string, string> = process.env.SMOKE_BASIC_AUTH
  ? { authorization: "Basic " + Buffer.from(process.env.SMOKE_BASIC_AUTH).toString("base64") }
  : {};

const results: { name: string; ok: boolean; detail: string }[] = [];
function check(name: string, ok: unknown, detail = "") {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? "  -> " + detail : ""}`);
}

type Got = { status: number; text: string; body: unknown; headers: Headers; error?: string };
async function get(path: string, accept = "application/json"): Promise<Got> {
  try {
    const res = await fetch(base + path, {
      headers: { accept, ...auth },
      redirect: "manual",
      signal: AbortSignal.timeout(60_000),
    });
    const text = await res.text();
    let body: unknown = null;
    if (accept === "application/json") {
      try {
        body = JSON.parse(text);
      } catch {
        /* checked by callers */
      }
    }
    return { status: res.status, text, body, headers: res.headers };
  } catch (e) {
    return { status: 0, text: "", body: null, headers: new Headers(), error: String((e as Error).message) };
  }
}

// Strings in an API payload that are our words (not token names, symbols, ids or links).
const NOT_COPY = new Set([
  "name",
  "symbol",
  "mint",
  "inMint",
  "outMint",
  "address",
  "id",
  "url",
  "logoUrl",
  "route",
  "path",
  "snapshotId",
  "requestId",
  "commit",
]);
function copyOf(v: unknown, key = "", out: string[] = [], names: string[] = []): string[] {
  if (typeof v === "string") {
    if (!NOT_COPY.has(key) && !/^https?:\/\//.test(v)) out.push(names.reduce((s, n) => s.split(n).join(" "), v));
  } else if (Array.isArray(v)) v.forEach((x) => copyOf(x, key, out, names));
  else if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const own = [o.name, o.symbol].filter((n): n is string => typeof n === "string" && n.trim().length > 1);
    for (const [k, x] of Object.entries(o)) copyOf(x, k, out, [...names, ...own]);
  }
  return out;
}
function noBannedWords(name: string, pieces: string[]) {
  const bad = pieces.flatMap((s) =>
    copyRules.filter(([re]) => re.test(s)).map(([, why]) => `${why}: "${s.slice(0, 60)}"`),
  );
  check(`${name}: no "safe", advice or promise words`, bad.length === 0, bad.slice(0, 2).join(" | "));
}
/** A data route: a valid payload (200) or a contract-valid error with the matching status. */
function dataRoute(
  name: string,
  r: Got,
  schema: {
    safeParse: (x: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } };
  },
  allowed: string[],
) {
  if (r.status === 200) {
    const p = schema.safeParse(r.body);
    check(
      `${name}: 200 payload matches the contract`,
      p.success,
      p.error?.issues
        .slice(0, 2)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join(" | "),
    );
  } else {
    const e = ApiErrorBody.safeParse(r.body);
    const code = e.success ? e.data.error.code : null;
    check(
      `${name}: answers ${allowed.join(" or ")}`,
      e.success && code && allowed.includes(code) && API_ERROR_STATUS[code] === r.status,
      `status ${r.status} ${code ?? r.error ?? r.text.slice(0, 80)}`,
    );
    check(`${name}: error is not cached`, /no-store/.test(r.headers.get("cache-control") ?? ""));
  }
  if (r.body) noBannedWords(name, copyOf(r.body));
}
const visibleText = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<!--[\s\S]*?-->/g, "") // React text separators sit inside words ("Data<!-- -->:")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

let code = 1;
try {
  console.log(`Lowtide smoke test against ${base}\n`);

  // ---- health
  const health = await get("/api/health");
  const h = Health.safeParse(health.body);
  check(
    "GET /api/health: 200 and matches the contract",
    health.status === 200 && h.success,
    `status ${health.status} ${health.error ?? ""}`,
  );
  check(
    "health: names every outside source once",
    h.success && ["coingecko", "jupiter", "solana_rpc"].every((s) => h.data.sources.some((x) => x.source === s)),
  );
  check("health: leaks no key or env name", !/CG-[A-Za-z0-9]{10,}|COINGECKO_PRO|x-cg-pro-api-key/i.test(health.text));

  const probe = await get("/api/health?probe=1");
  check(
    "GET /api/health?probe=1: 200 and matches the contract",
    probe.status === 200 && Health.safeParse(probe.body).success,
    `status ${probe.status}`,
  );

  // ---- data routes
  const busy = ["upstream_unavailable", "rate_limited"];
  dataRoute(`GET /api/wallet/<test key>`, await get(`/api/wallet/${TEST_WALLET}`), WalletReport, busy);
  let ex = await get(`/api/wallet/${EXAMPLE_ADDRESS}`);
  dataRoute("GET /api/wallet/example-basket", ex, WalletReport, busy);
  if (ex.status === 200) {
    const first = WalletReport.safeParse(ex.body);
    check(
      "example basket: carries the Example label",
      first.success && first.data.example !== null && /\bexample\b/i.test(first.data.example.label),
    );
    check(
      "example basket: credits CoinGecko",
      first.success && first.data.attribution.text === COINGECKO_ATTRIBUTION_TEXT,
    );
    // Progressive delivery: poll the same snapshot until every quote is in.
    let r = first.success ? first.data : null;
    let polls = 0;
    let sameSnapshot = true;
    while (r && !r.progress.complete && polls < 30) {
      await new Promise((res) => setTimeout(res, r!.progress.pollAfterMs ?? 1000));
      ex = await get(`/api/wallet/${EXAMPLE_ADDRESS}?snapshot=${r.snapshotId}`);
      polls++;
      const next = WalletReport.safeParse(ex.body);
      if (ex.status !== 200 || !next.success) break;
      sameSnapshot &&= next.data.snapshotId === r.snapshotId && next.data.progress.rowsDone >= r.progress.rowsDone;
      r = next.data;
    }
    check(
      `example basket: complete after ${polls} poll(s), same snapshot throughout`,
      !!r && r.progress.complete && sameSnapshot,
      r ? JSON.stringify(r.progress) : `status ${ex.status}`,
    );
    check(
      "example basket: carries its share payload (percentage only)",
      !!r &&
        r.share !== undefined &&
        r.share !== null &&
        SharePayload.safeParse(r.share).success &&
        !JSON.stringify(r.share).includes(EXAMPLE_ADDRESS),
    );
    const row = r?.holdings.find((x) => x.quote.kind === "quoted");
    if (r && row) {
      const t = await get(`/api/token/${row.token.mint}?address=${EXAMPLE_ADDRESS}`);
      dataRoute(`GET /api/token/<${row.token.symbol}>?address=example-basket`, t, TokenDetail, busy);
      const td = TokenDetail.safeParse(t.body);
      check(
        "token page: same snapshot as the wallet report, curve of at least 2 points",
        td.success && td.data.snapshotId === r.snapshotId && "points" in td.data.curve,
      );
      const c = await get(`/api/check?mint=${row.token.mint}&usd=250`);
      dataRoute(`GET /api/check?mint=<${row.token.symbol}>&usd=250`, c, RoundTripCheck, busy);
      const rc = RoundTripCheck.safeParse(c.body);
      check(
        'round trip: says "if the price stays the same" and includes $250',
        rc.success &&
          rc.data.assumption === "if the price stays the same" &&
          rc.data.rows.some((x) => x.putInUsd === 250),
      );
    }
  }
  dataRoute("GET /api/wallet/not-a-wallet", await get("/api/wallet/not-a-wallet"), WalletReport, ["invalid_address"]);
  dataRoute(
    "GET /api/wallet/<test key>?snapshot=bad",
    await get(`/api/wallet/${TEST_WALLET}?snapshot=bad`),
    WalletReport,
    ["invalid_request"],
  );
  dataRoute(
    `GET /api/token/<JUP>?address=<test key>`,
    await get(`/api/token/${JUP_MINT}?address=${TEST_WALLET}`),
    TokenDetail,
    ["not_found", ...busy],
  );
  dataRoute("GET /api/token/<JUP> (no address)", await get(`/api/token/${JUP_MINT}`), TokenDetail, ["invalid_request"]);
  dataRoute("GET /api/token/not-a-mint", await get("/api/token/not-a-mint"), TokenDetail, ["invalid_address"]);
  dataRoute("GET /api/check (no query)", await get("/api/check"), RoundTripCheck, ["invalid_request"]);
  dataRoute(
    "GET /api/check?mint=<JUP>&usd=500",
    await get(`/api/check?mint=${JUP_MINT}&usd=500`),
    RoundTripCheck,
    busy,
  );
  const ti = await get(`/api/token-info/${JUP_MINT}`);
  dataRoute("GET /api/token-info/<JUP>", ti, TokenInfo, busy);
  if (ti.status === 200) {
    const t = TokenInfo.safeParse(ti.body);
    check(
      "token info: credits CoinGecko and lists at most three pools",
      t.success && t.data.attribution.text === COINGECKO_ATTRIBUTION_TEXT && t.data.pools.top.length <= 3,
    );
  }
  dataRoute("GET /api/token-info/not-a-mint", await get("/api/token-info/not-a-mint"), TokenInfo, ["invalid_address"]);

  // ---- the Blink (Solana Actions): GETs only, its checks are POSTs
  const blinkHeaders = (h: Headers) =>
    h.get("access-control-allow-origin") === "*" &&
    /OPTIONS/.test(h.get("access-control-allow-methods") ?? "") &&
    h.get("x-action-version") === ACTION_VERSION &&
    h.get("x-blockchain-ids") === SOLANA_MAINNET_CAIP2;
  const aj = await get("/actions.json");
  const ajp = ActionsJson.safeParse(aj.body);
  check(
    "GET /actions.json: 200, matches the contract, maps /s/* to the action API",
    aj.status === 200 && ajp.success && ajp.data.rules.some((r) => r.pathPattern === "/s/*"),
    `status ${aj.status} ${aj.error ?? ""}`,
  );
  check("actions.json: CORS for any origin and the action headers", blinkHeaders(aj.headers));
  const act = await get("/api/actions/share/72");
  const actp = ActionGetResponse.safeParse(act.body);
  check(
    "GET /api/actions/share/72: 200 and matches the contract",
    act.status === 200 && actp.success,
    actp.error?.issues
      .slice(0, 2)
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join(" | ") ?? `status ${act.status}`,
  );
  check("Blink action: CORS for any origin and the action headers", blinkHeaders(act.headers));
  if (actp.success) {
    const a = actp.data;
    check(
      'Blink action: "My wallet is 72% real. What’s yours?", credits CoinGecko, two ways to check',
      a.title === "My wallet is 72% real. What’s yours?" &&
        a.description.includes(COINGECKO_ATTRIBUTION_TEXT) &&
        a.links?.actions.length === 2,
    );
    const icon = new URL(a.icon);
    let size = "";
    try {
      const res = await fetch(base + icon.pathname + icon.search, {
        headers: { accept: "image/png", ...auth },
        signal: AbortSignal.timeout(60_000),
      });
      const b = Buffer.from(await res.arrayBuffer());
      size =
        res.status === 200 && res.headers.get("content-type") === "image/png"
          ? `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`
          : `status ${res.status}`;
    } catch (e) {
      size = String((e as Error).message);
    }
    check(
      "Blink action: its icon is the square share card (PNG, 1080x1080)",
      icon.pathname === "/api/og/share-square/72" && size === "1080x1080",
      size,
    );
    noBannedWords("Blink action", [
      a.title,
      a.description,
      a.label,
      ...(a.links?.actions ?? []).flatMap((l) => [l.label, ...(l.parameters ?? []).map((p) => p.label ?? "")]),
    ]);
  }

  // ---- pages: credit, words, headers
  const pages = [
    "/",
    `/w/${TEST_WALLET}`,
    `/w/${EXAMPLE_ADDRESS}`,
    `/w/${TEST_WALLET}/t/${JUP_MINT}`,
    "/check",
    "/watch",
    "/how",
  ];
  for (const path of pages) {
    const p = await get(path, "text/html");
    const text = visibleText(p.text);
    check(`page ${path}: 200 HTML`, p.status === 200 && /<html/i.test(p.text), `status ${p.status} ${p.error ?? ""}`);
    // A wallet page arrives as its loading skeleton (no figures yet): its credit comes with the report or its error, so
    // nothing moves when the data lands. Every page that arrives with CoinGecko figures carries the linked credit.
    const credited = text.includes(COINGECKO_ATTRIBUTION_TEXT) && p.text.includes(`href="${COINGECKO_API_URL}"`);
    const skeletonOnly = path.startsWith("/w/") && /aria-busy="true"/.test(p.text) && !/\$\d/.test(text);
    check(
      `page ${path}: "${COINGECKO_ATTRIBUTION_TEXT}" credit, linked${!credited && skeletonOnly ? " (arrives with the data: the page is a loading skeleton with no figures)" : ""}`,
      credited || skeletonOnly,
    );
    check(
      `page ${path}: security headers`,
      !!p.headers.get("content-security-policy") && p.headers.get("x-content-type-options") === "nosniff",
    );
    noBannedWords(`page ${path}`, [text]);
    if (path.includes(TEST_WALLET))
      check(`page ${path}: no recorded example data`, !/real quotes recorded/i.test(text));
    if (path === "/") {
      check(
        "landing: the Sea glass page (heading, the theme script that picks light or dark before the first paint, a link to the example basket)",
        /<div class="sg"/.test(p.text) &&
          text.includes("What’s your wallet really worth?") &&
          /<script nonce="[^"]+">[^<]*localStorage\.getItem\("lowtide-theme"\)/.test(p.text) &&
          p.text.includes(`href="/w/${EXAMPLE_ADDRESS}"`),
      );
    }
  }
  const bad = await get("/w/not-a-wallet", "text/html");
  check(
    "page /w/not-a-wallet: plain error, not a crash",
    bad.status < 500 && /(?:not|isn['’]t) a Solana address/i.test(visibleText(bad.text)),
    `status ${bad.status}`,
  );
  const nf = await get("/no-such-page", "text/html");
  check("unknown page is a real 404", nf.status === 404, `status ${nf.status}`);
  const lab = await get("/lab/tokens", "text/html");
  check("token lab is not served (404) unless LOWTIDE_LAB=1", lab.status === 404, `status ${lab.status}`);

  // Videos under /media/ answer byte ranges (Safari plays video only then): a HEAD of the file says it takes ranges,
  // and one GET for the first 100 bytes gets them. Accept-Ranges is read from the HEAD, not the 206: a CDN in front of
  // the server can drop it from a 206 it serves.
  try {
    const url = base + mediaUrl("shore-phone.webm");
    const head = await fetch(url, {
      method: "HEAD",
      headers: auth,
      redirect: "manual",
      signal: AbortSignal.timeout(60_000),
    });
    const ar = head.headers.get("accept-ranges") ?? "";
    const res = await fetch(url, {
      headers: { range: "bytes=0-99", ...auth },
      redirect: "manual",
      signal: AbortSignal.timeout(60_000),
    });
    const got = (await res.arrayBuffer()).byteLength;
    const cr = res.headers.get("content-range") ?? "";
    check(
      "media: a Range request answers 206 with Content-Range and 100 bytes",
      head.status === 200 && ar === "bytes" && res.status === 206 && /^bytes 0-99\/\d+$/.test(cr) && got === 100,
      `HEAD ${head.status}, accept-ranges "${ar}"; range GET ${res.status}, content-range "${cr}", ${got} bytes`,
    );
  } catch (e) {
    check("media: a Range request answers 206 with Content-Range and 100 bytes", false, String((e as Error).message));
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} checks passed against ${base}`);
  if (failed.length)
    console.log("Failed:\n" + failed.map((f) => `  - ${f.name}${f.detail ? " (" + f.detail + ")" : ""}`).join("\n"));
  code = failed.length ? 1 : 0;
} finally {
  await server?.stop();
}
process.exit(code);

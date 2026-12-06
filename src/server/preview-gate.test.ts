import { describe, expect, it } from "vitest";
import { basicPassword, PREVIEW_PATH, previewGate, previewToken, safeNext, withNoindex } from "./preview-gate";

const PW = "test-only-preview-pw";
const ON = { PREVIEW_PASSWORD: PW } as NodeJS.ProcessEnv;
const OFF = {} as NodeJS.ProcessEnv;
const PAGE = { accept: "text/html,application/xhtml+xml" };
const basic = (pw: string) => `Basic ${Buffer.from(`any:${pw}`).toString("base64")}`;
// A distinct client IP per test, so the shared per-IP limiter never carries over between tests.
let ipSeq = 0;
const ip = () => ({ "x-forwarded-for": `203.0.113.${++ipSeq}` });

const get = (path: string, headers: Record<string, string> = {}, method = "GET") =>
  new Request(`http://localhost${path}`, { method, headers: { ...ip(), ...headers } });
const unlock = (body: string, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${PREVIEW_PATH}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    body,
  });

describe("preview gate", () => {
  it("does nothing without PREVIEW_PASSWORD", async () => {
    expect(await previewGate(get("/", PAGE), OFF)).toBeNull();
    expect(await previewGate(get("/api/wallet/x"), OFF)).toBeNull();
    expect(await previewGate(get(PREVIEW_PATH, PAGE), OFF)).toBeNull();
    const r = withNoindex(new Response("ok"), OFF);
    expect(r.headers.get("x-robots-tag")).toBeNull();
  });

  it("shows the password page to a page navigation without the password", async () => {
    const r = await previewGate(get("/w/abc?x=1", PAGE), ON);
    expect(r?.status).toBe(401);
    expect(r?.headers.get("content-type")).toContain("text/html");
    expect(r?.headers.get("cache-control")).toBe("no-store");
    expect(r?.headers.get("www-authenticate")).toBeNull();
    const html = await r!.text();
    expect(html).toContain(`action="${PREVIEW_PATH}"`);
    expect(html).toContain('name="next" value="/w/abc?x=1"');
    expect(html).not.toContain(PW);
  });

  it("answers a plain 401 to API calls and assets without the password", async () => {
    for (const path of ["/api/wallet/abc", "/api/nope", "/assets/app.js", "/landing/shore-desk.webm"]) {
      const r = await previewGate(get(path), ON);
      expect(r?.status).toBe(401);
      expect(r?.headers.get("content-type")).toContain("text/plain");
    }
    expect((await previewGate(get("/api/watch", {}, "POST"), ON))?.status).toBe(401);
  });

  it("keeps the healthcheck and the public PWA files open", async () => {
    expect(await previewGate(get("/api/health"), ON)).toBeNull();
    expect(await previewGate(get("/api/health", {}, "HEAD"), ON)).toBeNull();
    expect(await previewGate(get("/sw.js"), ON)).toBeNull();
    expect(await previewGate(get("/manifest.webmanifest"), ON)).toBeNull();
    expect(await previewGate(get("/favicon.ico"), ON)).toBeNull();
    expect((await previewGate(get("/api/health", {}, "POST"), ON))?.status).toBe(401);
    expect((await previewGate(get("/api/health/x"), ON))?.status).toBe(401);
  });

  it("lets a request with the cookie through, and refuses a wrong cookie", async () => {
    expect(await previewGate(get("/", { ...PAGE, cookie: `a=1; lt_preview=${previewToken(PW)}` }), ON)).toBeNull();
    expect((await previewGate(get("/", { ...PAGE, cookie: `lt_preview=${previewToken("other")}` }), ON))?.status).toBe(
      401,
    );
    expect((await previewGate(get("/", { ...PAGE, cookie: `lt_preview=${PW}` }), ON))?.status).toBe(401);
  });

  it("lets Basic auth with any username through", async () => {
    expect(await previewGate(get("/api/wallet/abc", { authorization: basic(PW) }), ON)).toBeNull();
    expect((await previewGate(get("/api/wallet/abc", { authorization: basic("nope") }), ON))?.status).toBe(401);
    expect(basicPassword("Bearer abc")).toBeNull();
    expect(basicPassword(`Basic ${Buffer.from("nocolon").toString("base64")}`)).toBeNull();
  });

  it("sets the cookie and returns to the page after the right password", async () => {
    const r = await previewGate(
      unlock(`password=${encodeURIComponent(PW)}&next=%2Fw%2Fabc`, { ...ip(), "x-forwarded-proto": "https" }),
      ON,
    );
    expect(r?.status).toBe(303);
    expect(r?.headers.get("location")).toBe("/w/abc");
    const cookie = r?.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`lt_preview=${previewToken(PW)}`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Secure");
    expect(cookie).not.toContain(PW);
    const plain = await previewGate(unlock(`password=${encodeURIComponent(PW)}`, ip()), ON);
    expect(plain?.headers.get("set-cookie")).not.toContain("Secure");
    expect(plain?.headers.get("location")).toBe("/");
  });

  it("shows the page again with an error after a wrong password", async () => {
    const r = await previewGate(unlock("password=nope&next=%2Fwatch", ip()), ON);
    expect(r?.status).toBe(401);
    expect(r?.headers.get("set-cookie")).toBeNull();
    const html = await r!.text();
    expect(html).toContain('role="alert"');
    expect(html).toContain('value="/watch"');
  });

  it("limits password tries per IP, right or wrong", async () => {
    const from = { "x-forwarded-for": "198.51.100.7" };
    for (let i = 0; i < 10; i++) expect((await previewGate(unlock("password=nope", from), ON))?.status).toBe(401);
    const limited = await previewGate(unlock(`password=${encodeURIComponent(PW)}`, from), ON);
    expect(limited?.status).toBe(429);
    expect(Number(limited?.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("only returns to same-site paths", () => {
    expect(safeNext("/w/abc?x=1")).toBe("/w/abc?x=1");
    for (const bad of [
      null,
      "",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      PREVIEW_PATH,
      "w/abc",
      "/a\nb",
    ]) {
      expect(safeNext(bad)).toBe("/");
    }
  });

  it("escapes the return path in the page", async () => {
    const r = await previewGate(get(`/x?q=%22%3E%3Cscript%3E`, PAGE), ON);
    const html = await r!.text();
    expect(html).not.toContain('"><script>');
  });

  it("marks responses noindex while the gate is on", () => {
    expect(withNoindex(new Response("ok"), ON).headers.get("x-robots-tag")).toBe("noindex");
    const frozen = Response.redirect("http://localhost/", 302);
    expect(withNoindex(frozen, ON).headers.get("x-robots-tag")).toBe("noindex");
  });
});

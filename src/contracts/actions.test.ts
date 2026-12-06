import type * as Spec from "@solana/actions-spec";
import { describe, expect, it } from "vitest";
import {
  ACTION_VERSION,
  ActionErrorBody,
  ActionGetResponse,
  ActionParameter,
  ActionPostRequest,
  ActionPostResponse,
  ActionsJson,
  ApiErrorBody,
  LinkedAction,
  SOLANA_MAINNET_CAIP2,
  type BlinkAction,
} from "./index";

const O = "https://lowtide.test";
const field = {
  type: "text",
  name: "address",
  label: "Any Solana address",
  required: true,
  pattern: "^[1-9A-HJ-NP-Za-km-z]{32,44}$",
  patternDescription: "A Solana address.",
} as const;
const action = (over: Partial<BlinkAction> = {}): BlinkAction => ({
  type: "action",
  icon: `${O}/api/og/share/72`,
  title: "My wallet is 72% real. What’s yours?",
  description: "Check your own wallet. Powered by CoinGecko API.",
  label: "Check my wallet",
  links: {
    actions: [
      { type: "post", href: `${O}/api/actions/check`, label: "Check my wallet" },
      { type: "post", href: `${O}/api/actions/check?address={address}`, label: "Check", parameters: [field] },
    ],
  },
  ...over,
});
const ok = (schema: { safeParse: (x: unknown) => { success: boolean } }, x: unknown) => schema.safeParse(x).success;

describe("Blink contracts (Solana Actions v2.4, read-only subset)", () => {
  it("fit the spec’s own types", () => {
    // Compile-time: each of our payloads is a valid payload of the spec's types (tsc checks these lines).
    const get: Spec.ActionGetResponse = ActionGetResponse.parse(action());
    const post: Spec.ActionPostResponse = ActionPostResponse.parse({
      type: "post",
      message: "This wallet is 54% real.",
      links: { next: { type: "inline", action: action() } },
    });
    const link: Spec.ActionPostResponse = ActionPostResponse.parse({
      type: "external-link",
      externalLink: `${O}/w/example-basket`,
    });
    const rules: Spec.ActionsJson = ActionsJson.parse({
      rules: [{ pathPattern: "/s/*", apiPath: "/api/actions/share/*" }],
    });
    // And what a spec client sends, we read.
    const req: Spec.ActionPostRequest<{ address: string }> = {
      account: "US517G5965aydkZ46HS38QLi7UQiSojurfbQfKCELFx",
      data: { address: "example-basket" },
    };
    expect(ActionPostRequest.safeParse(req).success).toBe(true);
    expect([get, post, link, rules].every(Boolean)).toBe(true);
    expect(ACTION_VERSION).toBe("2.4");
    expect(SOLANA_MAINNET_CAIP2).toBe("solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp");
  });

  it("never ask anyone to sign: transaction and message actions fail the contract", () => {
    for (const type of ["transaction", "message"]) {
      expect(ok(LinkedAction, { type, href: `${O}/api/actions/check`, label: "Sign" }), type).toBe(false);
      expect(ok(ActionPostResponse, { type, transaction: "AAAA", data: "x" }), type).toBe(false);
    }
    expect(
      ok(ActionPostResponse, {
        type: "post",
        links: { next: { type: "inline", action: action() } },
        transaction: "AAAA",
      }),
    ).toBe(false);
  });

  it("credit CoinGecko in every action shown", () => {
    expect(ok(ActionGetResponse, action())).toBe(true);
    expect(ok(ActionGetResponse, action({ description: "Check your own wallet." }))).toBe(false);
    expect(
      ok(ActionPostResponse, {
        type: "post",
        links: { next: { type: "inline", action: action({ description: "No credit." }) } },
      }),
    ).toBe(false);
  });

  it("keep labels to five words, icons and links absolute http(s), and strict shapes", () => {
    expect(ok(ActionGetResponse, action({ label: "Check the whole wallet right now" }))).toBe(false);
    expect(ok(ActionGetResponse, action({ label: " Check" }))).toBe(false);
    expect(ok(ActionGetResponse, action({ icon: "/api/og/share/72" }))).toBe(false);
    expect(ok(ActionGetResponse, action({ icon: "javascript:alert(1)" }))).toBe(false);
    expect(ok(LinkedAction, { type: "post", href: "/api/actions/check", label: "Check" })).toBe(false);
    expect(ok(LinkedAction, { type: "external-link", href: "ftp://lowtide.test/x", label: "Open" })).toBe(false);
    expect(ok(ActionGetResponse, { ...action(), amountUsd: 12 })).toBe(false);
    expect(ok(ActionPostResponse, { type: "external-link", externalLink: `${O}/w/x`, address: "x" })).toBe(false);
  });

  it("match each {name} in a link with its field, and a pattern with its description", () => {
    expect(ok(LinkedAction, { type: "post", href: `${O}/api/actions/check?address={address}`, label: "Check" })).toBe(
      false,
    );
    expect(
      ok(LinkedAction, { type: "post", href: `${O}/api/actions/check`, label: "Check", parameters: [field] }),
    ).toBe(false);
    expect(ok(ActionParameter, { ...field, patternDescription: undefined })).toBe(false);
    expect(ok(ActionParameter, { ...field, pattern: "([" })).toBe(false);
    expect(ok(ActionParameter, { ...field, type: "number" })).toBe(false);
  });

  it("read a client’s POST body loosely (extra fields allowed, as the spec says), but typed", () => {
    expect(ok(ActionPostRequest, { account: "abc", data: { address: "x" }, extra: 1 })).toBe(true);
    expect(ok(ActionPostRequest, {})).toBe(true);
    expect(ok(ActionPostRequest, { account: 12 })).toBe(false);
    expect(ok(ActionPostRequest, { account: "x".repeat(65) })).toBe(false);
  });

  it("error bodies carry the spec’s message and our error, with the same words; our API error parser reads them too", () => {
    const body = {
      message: "That is not a Solana address.",
      error: { code: "invalid_address", message: "That is not a Solana address.", field: "address" },
    };
    expect(ok(ActionErrorBody, body)).toBe(true);
    expect(ok(ApiErrorBody, body)).toBe(true);
    expect(ok(ActionErrorBody, { ...body, message: "Something else." })).toBe(false);
    expect(ok(ActionErrorBody, { message: "x" })).toBe(false);
  });

  it("actions.json: relative rules only, at least one", () => {
    expect(ok(ActionsJson, { rules: [] })).toBe(false);
    expect(ok(ActionsJson, { rules: [{ pathPattern: "s/*", apiPath: "/api/actions/share/*" }] })).toBe(false);
    expect(ok(ActionsJson, { rules: [{ pathPattern: "/s/*", apiPath: "/api/actions/share/*", extra: true }] })).toBe(
      false,
    );
  });
});

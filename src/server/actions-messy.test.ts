/**
 * The Blink on the messy example basket, from its recorded report (fixtures/example-messy.json): an example like the
 * simple one, said so in every line, and never treated as the person's own wallet.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WalletReport } from "@/contracts";
import { sharePayloadOf } from "@/engine/report";
import { postCheck } from "./actions-check";
import { O, answers, expectPlainCopy, nextAction, post } from "./actions-test-kit";

const fixture = WalletReport.parse(
  JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../fixtures/example-messy.json"), "utf8")),
);
const report: WalletReport = { ...fixture, share: sharePayloadOf(fixture, null) };

describe("the Blink on the messy example", () => {
  it("says it is an example basket, links its own report and marks every share link as an example", async () => {
    const r = await postCheck(post("/api/actions/check?address=example-messy", {}), answers(report));
    const a = (await nextAction(r)).action;
    expect(a.title).toMatch(/^This example basket is \d{1,3}% real$/);
    expect(a.description).toContain("Example basket, live prices and quotes.");
    expect(a.description).not.toMatch(/\bwallet\b/i);
    expect(a.icon).toContain("example=1");
    const links = a.links!.actions;
    expect(links.find((l) => l.label === "Full report")!.href).toContain("address=example-messy");
    expect(links.find((l) => l.label === "Share on X")!.href).toMatch(/\/api\/actions\/share-x\/\d+\?example=1/);
    for (const l of links) expect(l.href.startsWith(O) || l.href.startsWith("/")).toBe(true);
    expectPlainCopy(a);
  });

  it("its share payload is marked as the example, with the basket's token count", () => {
    expect(report.share).toMatchObject({ example: true, tokenCount: fixture.holdings.length });
  });
});

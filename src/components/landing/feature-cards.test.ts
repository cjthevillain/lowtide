import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FEATURE_SNAPSHOT } from "@/contracts/client";
import { formatPctChange, formatPrice, formatTokenAmount, formatUsd, formatUtc } from "@/lib/format";
import { curveCountOf } from "@/components/app/token/curve-note";
import { backPctWords } from "./FeatureCards";
import { featureNote } from "./SeaChapters";

describe("the feature cards' words", () => {
  it("the footnote: live with its quote time (UTC until the page is live, in its title after), else the snapshot's day", () => {
    const live = renderToStaticMarkup(
      createElement(Fragment, null, featureNote({ live: true, at: "2026-12-07T05:35:20.000Z" })),
    );
    expect(live).toContain("Example data, live: quoted <time");
    expect(live).toContain('title="7 Dec 2026, 05:35 UTC"');
    expect(live).toContain(">05:35 UTC</time>");
    expect(featureNote(FEATURE_SNAPSHOT)).toBe("Example data from 3 Dec 2026");
  });

  it("the dated snapshot reads as it was recorded on 3 Dec 2026", () => {
    const t = FEATURE_SNAPSHOT.token;
    expect(`${t.symbol} · ${formatPrice(t.priceUsd)} · ${formatPctChange(t.change24hPct!)} in 24h`).toBe(
      "DELIA · $0.00005544 · −58.7% in 24h",
    );
    expect(
      `Example: ${formatTokenAmount(t.amountRaw, t.decimals)} ${t.symbol} · ${curveCountOf(17, false)}, ${formatUtc(t.curve.at)}`,
    ).toBe("Example: 13,000,000 DELIA · 17\u00a0quotes, 3 Dec 2026, 15:48 UTC");
    expect(FEATURE_SNAPSHOT.check.rows.map((r) => `${formatUsd(r.backUsd)} · ${backPctWords(r.pct)}`)).toEqual([
      "$48.36 · 96%",
      "$95.84 · 95%",
      "$446.67 · 89%",
      "$823.36 · 82%",
    ]);
    expect(formatUtc(FEATURE_SNAPSHOT.check.at)).toBe("3 Dec 2026, 17:54 UTC");
  });

  it("what comes back is a whole % rounded down, never more than came back", () => {
    expect([backPctWords(95.99), backPctWords(96), backPctWords(0.4), backPctWords(-1)]).toEqual([
      "95%",
      "96%",
      "0%",
      "0%",
    ]);
  });
});

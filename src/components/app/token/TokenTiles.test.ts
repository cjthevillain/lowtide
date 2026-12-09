/**
 * The token page's tile grid, and its captions: shown exactly when the engine flags the number (contracts/rules.ts), at, just under
 * and just over each line, and never for an unknown value or a tile with no flag. Values are TEST DATA.
 */
import { describe, expect, it } from "vitest";
import { CREATOR_FLAG_PCT, NEW_POOL_HOURS, TOP10_FLAG_PCT, type Tile } from "@/contracts/client";
import { tileColumns, tileFlag } from "./TokenTiles";

const AT = "2026-12-04T04:21:00.000Z";
const tile = (id: Tile["id"], value: number | null, unit: Tile["unit"]): Tile => ({
  id,
  label: id,
  value:
    value === null
      ? { value: null, reason: "not_listed", source: "coingecko" }
      : { value, source: "coingecko", at: AT },
  unit,
});

describe("tile captions follow the engine's flag lines", () => {
  it("pool age: under 48 hours is new", () => {
    expect(NEW_POOL_HOURS).toBe(48);
    expect(tileFlag(tile("pool_age", 47.9, "hours"))).toBe("Opened in the last 2 days");
    expect(tileFlag(tile("pool_age", 48, "hours"))).toBeNull();
    expect(tileFlag(tile("pool_age", 48.1, "hours"))).toBeNull();
    expect(tileFlag(tile("pool_age", 0.2, "hours"))).toBe("Opened in the last 2 days");
  });

  it("top 10 holders: 50% or more", () => {
    expect(TOP10_FLAG_PCT).toBe(50);
    expect(tileFlag(tile("top10_holders", 49.9, "pct"))).toBeNull();
    expect(tileFlag(tile("top10_holders", 50, "pct"))).toBe("Half or more of the supply");
    expect(tileFlag(tile("top10_holders", 50.1, "pct"))).toBe("Half or more of the supply");
  });

  it("creator share: 10% or more", () => {
    expect(CREATOR_FLAG_PCT).toBe(10);
    expect(tileFlag(tile("creator_share", 9.9, "pct"))).toBeNull();
    expect(tileFlag(tile("creator_share", 10, "pct"))).toBe("10% or more of the supply");
    expect(tileFlag(tile("creator_share", 10.1, "pct"))).toBe("10% or more of the supply");
  });

  it("no caption for an unknown value or a tile without a flag", () => {
    expect(tileFlag(tile("creator_share", null, "pct"))).toBeNull();
    expect(tileFlag(tile("pool_size", 0.0000008, "usd"))).toBeNull();
    expect(tileFlag(tile("holders", 22, "count"))).toBeNull();
    expect(tileFlag(tile("volume_24h", 0, "usd"))).toBeNull();
  });
});

describe("the tiles' grid", () => {
  it("leaves no hole in its last row: four in a row in the one-column card, rows of two elsewhere", () => {
    expect(tileColumns(4, "column")).toBe("grid-cols-4");
    expect(tileColumns(6, "column")).toBe("grid-cols-3");
    for (const n of [4, 6]) {
      expect(tileColumns(n, "panel")).toBe("grid-cols-2");
      expect(tileColumns(n, "page")).toBe("grid-cols-2");
    }
  });
});

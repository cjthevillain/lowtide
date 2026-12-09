import { describe, expect, it } from "vitest";
import { localClock, localDate, localDayMonth, localRange, localWhen } from "./local-time";

const NOW = Date.parse("2026-12-08T17:30:00Z");
const berlin = { now: NOW, timeZone: "Europe/Berlin" };

describe("times in the visitor's clock", () => {
  it("today is the clock alone, in the visitor's zone", () => {
    expect(localWhen("2026-12-08T17:13:07Z", berlin)).toBe("18:13");
    expect(localWhen("2026-12-08T17:13:07Z", { ...berlin, seconds: true })).toBe("18:13:07");
    expect(localWhen("2026-12-08T17:13:07Z", { now: NOW, timeZone: "UTC" })).toBe("17:13");
  });

  it("another day gets its date; another year its year; the day is the visitor's, not UTC's", () => {
    expect(localWhen("2026-12-02T14:02:00Z", berlin)).toBe("2 Dec, 15:02");
    expect(localWhen("2025-12-02T14:02:00Z", berlin)).toBe("2 Dec 2025, 15:02");
    // 23:30 UTC on the 7th is already the 8th in Berlin: today there.
    expect(localWhen("2026-12-07T23:30:00Z", berlin)).toBe("00:30");
    expect(localWhen("2026-12-07T23:30:00Z", { now: NOW, timeZone: "UTC" })).toBe("7 Dec, 23:30");
  });

  it("a range says its day once", () => {
    expect(localRange("2026-12-08T17:11:00Z", "2026-12-08T17:14:00Z", berlin)).toBe("18:11 to 18:14");
    expect(localRange("2026-12-02T14:01:00Z", "2026-12-02T14:04:00Z", berlin)).toBe("2 Dec, 15:01 to 15:04");
    expect(localRange("2026-12-08T17:11:00Z", "2026-12-08T17:11:40Z", berlin)).toBe("18:11");
    expect(localRange("2026-12-07T22:50:00Z", "2026-12-07T23:10:00Z", berlin)).toBe("7 Dec, 23:50 to 00:10");
  });

  it("a stamp's parts: the day with or without its year, and the clock, all in the visitor's zone", () => {
    expect(localDate("2026-12-02T18:13:05Z", "UTC")).toBe("2 Dec 2026");
    expect(localDate("2026-12-31T23:30:00Z", "Europe/Berlin")).toBe("1 Jan 2027");
    expect(localDayMonth("2026-12-02T23:30:00Z", "Europe/Berlin")).toBe("3 Dec");
    expect(localClock("2026-12-02T18:13:05Z", { timeZone: "Europe/Berlin" })).toBe("19:13");
  });
});

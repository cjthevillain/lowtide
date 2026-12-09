import { describe, expect, it } from "vitest";
import { HALF_HOURS, quietChoices } from "./RulesList";

describe("quiet-hour choices", () => {
  it("are every half hour in 24 h, from 00:00 to 23:30", () => {
    expect(HALF_HOURS).toHaveLength(48);
    expect(HALF_HOURS.slice(0, 3)).toEqual(["00:00", "00:30", "01:00"]);
    expect(HALF_HOURS.at(-1)).toBe("23:30");
  });

  it("keep a time already set between two half hours, in its place", () => {
    const c = quietChoices("05:45");
    expect(c).toHaveLength(49);
    expect(c.slice(c.indexOf("05:30"), c.indexOf("05:30") + 3)).toEqual(["05:30", "05:45", "06:00"]);
    expect(quietChoices("06:00")).toEqual(HALF_HOURS);
  });
});

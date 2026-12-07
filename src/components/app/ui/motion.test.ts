/**
 * Where a counted number starts: from 0 the first time, at once under reduced motion, and from where it came to rest
 * when the same number is mounted again (a resize that swaps the layout, a phone rotating, a page shown again).
 */
import { afterEach, describe, expect, it } from "vitest";
import { countStart, forgetRested, rest, restedAt, subscribeMedia } from "./motion";

afterEach(() => forgetRested());

describe("count-up start", () => {
  it("counts up from 0 the first time a number is shown", () => {
    expect(countStart(3144.4, false, "wallet:A:sold-now")).toBe(0);
    expect(countStart(3144.4, false)).toBe(0);
  });

  it("shows the value at once under reduced motion", () => {
    expect(countStart(3144.4, true, "wallet:A:sold-now")).toBe(3144.4);
    expect(countStart(3144.4, true)).toBe(3144.4);
  });

  it("a number mounted again with the same value starts there, so it does not move", () => {
    rest("wallet:A:sold-now", 3144.4);
    expect(countStart(3144.4, false, "wallet:A:sold-now")).toBe(3144.4);
  });

  it("a number mounted again with a new value glides from where it rested, not from 0", () => {
    rest("token:A:M", 1428.68);
    expect(countStart(700.5, false, "token:A:M")).toBe(1428.68);
  });

  it("keys keep numbers apart, and a number without a key keeps the first-time count", () => {
    rest("wallet:A:sold-now", 3144.4);
    expect(countStart(3144.4, false, "wallet:B:sold-now")).toBe(0);
    expect(countStart(3144.4, false)).toBe(0);
    expect(restedAt(undefined)).toBeUndefined();
    rest(undefined, 5);
    expect(restedAt(undefined)).toBeUndefined();
  });
});

describe("media queries", () => {
  it("hand the same subscribe function to every render, so the listener is not added again each time", () => {
    expect(subscribeMedia("(min-width: 64rem)")).toBe(subscribeMedia("(min-width: 64rem)"));
    expect(subscribeMedia("(min-width: 64rem)")).not.toBe(subscribeMedia("(min-width: 80rem)"));
  });
});

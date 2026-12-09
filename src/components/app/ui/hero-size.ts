/**
 * The hero value's size. Very large values (a whale or an exchange wallet: "$79,598,661.38") step down so they stay on
 * one line on a phone: 13 characters or fewer is Display (56 px), 14 to 15 is 44 px, more is 36 px. On the narrowest
 * phones the size also follows the screen width, so the value fits its box; the line height stays.
 */
import { splitUsd } from "@/lib/format";

/** The characters of the widest of `values` as the hero prints them ("$1,091,706.69" is 13). */
export function heroChars(values: number[]): number {
  return Math.max(
    0,
    ...values.map((v) => {
      const s = splitUsd(v);
      return s.whole.length + s.decimals.length;
    }),
  );
}

/** The stepped size in px for `chars` characters; undefined means Display. */
export function heroStep(chars: number): number | undefined {
  return chars <= 13 ? undefined : chars <= 15 ? 44 : 36;
}

/**
 * The CSS font size for `chars` characters: the step, capped by the screen. On a phone the box is the screen less 64 px
 * (the page's 16 px and the hero's own 16 px on each side, the lane the cards' words share), and a value takes about half its font size per character, so this only shrinks a long value on a narrow
 * screen. Desktop boxes fit every step at full size.
 */
export function heroFontSize(chars: number): string {
  return `min(${heroStep(chars) ?? 56}px, calc((100vw - 64px) / ${chars / 2}))`;
}

/**
 * "Clean sale", the app's name for the exit door: how much of the bag sells while keeping about 95% of the screen
 * price. One set of words for the Holdings table, the token panel and the token page, so a token reads the same on
 * each: "Whole bag", "Up to $300", "Part of bag" (too few quotes to place it), "None" or "Not available".
 */
import { NOT_AVAILABLE, type ExitDoor } from "@/contracts/client";
import { formatUsdWhole } from "@/lib/format";

export const CLEAN_SALE = "Clean sale";

export function cleanSaleWords(d: ExitDoor): string {
  switch (d.kind) {
    case "whole_bag":
      return "Whole bag";
    case "part_of_bag":
      return d.measured ? `Up to ${formatUsdWhole(d.measured.usd)}` : "Part of bag";
    case "none":
      return "None";
    case "unknown":
      return NOT_AVAILABLE;
  }
}

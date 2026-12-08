/** The words for each example basket: the switch's, the wallet menu's and Check a wallet's cards'. */
import type { ExampleAddress } from "@/contracts/client";

export const EXAMPLE_NAMES: Record<ExampleAddress, "Simple" | "Messy"> = {
  "example-basket": "Simple",
  "example-messy": "Messy",
};

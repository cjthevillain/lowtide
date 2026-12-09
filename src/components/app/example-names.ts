/** The words for each example basket: the switch's, the wallet menu's and Check a wallet's cards', and its title. */
import { isExampleAddress, type ExampleAddress } from "@/contracts/client";

export const EXAMPLE_NAMES: Record<ExampleAddress, "Simple" | "Messy"> = {
  "example-basket": "Simple",
  "example-messy": "Messy",
};

/** The heading, the wallet chip and the tab title of each example. */
export const EXAMPLE_TITLES: Record<ExampleAddress, string> = {
  "example-basket": "Example basket",
  "example-messy": "Messy example",
};

/** An example's title, or null for a wallet. */
export const exampleTitle = (address: string): string | null =>
  isExampleAddress(address) ? EXAMPLE_TITLES[address] : null;

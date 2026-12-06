/** Whether the address in view is the example basket, a connected wallet or one read without a wallet. */
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import { useSession } from "./data/session";

/** "Read-only", "Connected" or "Example basket" for an address in view. */
export function useWalletMode(address: string): "example" | "connected" | "read-only" {
  const connected = useSession((s) => s.connected?.address ?? null);
  if (address === EXAMPLE_ADDRESS) return "example";
  return connected === address ? "connected" : "read-only";
}

export const MODE_WORD = { example: "Example basket", connected: "Connected", "read-only": "Read-only" } as const;

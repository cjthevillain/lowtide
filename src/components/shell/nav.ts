import type { IconName } from "../Icon";

/** App destinations, in the mobile tab bar and the desktop sidebar. How we calculate is the "?" (HelpLink.tsx). */
export type NavItem = {
  key: "wallet" | "check" | "watch";
  label: string;
  icon: IconName;
  to: "/check" | "/watch" | null;
};

export const NAV_ITEMS: NavItem[] = [
  // Wallet goes to the wallet in view, or home when none is open yet.
  { key: "wallet", label: "Wallet", icon: "wallet", to: null },
  { key: "check", label: "Check", icon: "check", to: "/check" },
  { key: "watch", label: "Watch", icon: "watch", to: "/watch" },
];

/** Which item is active for a path. */
export function activeKey(pathname: string): NavItem["key"] | null {
  if (pathname === "/w" || pathname.startsWith("/w/")) return "wallet";
  if (pathname.startsWith("/check")) return "check";
  if (pathname.startsWith("/watch")) return "watch";
  return null;
}

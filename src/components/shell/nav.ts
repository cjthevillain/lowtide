import type { IconName } from "../Icon";

/** App destinations. Mobile bottom nav shows the first three; the desktop sidebar shows all. */
export type NavItem = {
  key: "wallet" | "check" | "watch" | "how";
  label: string;
  icon: IconName;
  to: "/check" | "/watch" | "/how" | null;
  mobile: boolean;
};

export const NAV_ITEMS: NavItem[] = [
  // Wallet goes to the wallet in view, or home when none is open yet.
  { key: "wallet", label: "Wallet", icon: "wallet", to: null, mobile: true },
  { key: "check", label: "Check", icon: "check", to: "/check", mobile: true },
  { key: "watch", label: "Watch", icon: "watch", to: "/watch", mobile: true },
  { key: "how", label: "How we calculate", icon: "info", to: "/how", mobile: false },
];

/** Which item is active for a path. */
export function activeKey(pathname: string): NavItem["key"] | null {
  if (pathname === "/w" || pathname.startsWith("/w/")) return "wallet";
  if (pathname.startsWith("/check")) return "check";
  if (pathname.startsWith("/watch")) return "watch";
  if (pathname.startsWith("/how")) return "how";
  return null;
}

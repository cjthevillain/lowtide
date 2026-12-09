import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Icon } from "../Icon";
import { openCheckWallet } from "../app/check-wallet";
import { useAddressInView } from "../app/data/session";
import { NAV_ITEMS, activeKey, type NavItem } from "./nav";

/**
 * One nav entry as a link. Wallet points at the wallet in view (a valid one in the URL, or opened earlier in this tab);
 * with none, it is a button that opens Check a wallet.
 */
function NavLink({
  item,
  active,
  className,
  children,
}: {
  item: NavItem;
  active: boolean;
  className: string;
  children: ReactNode;
}) {
  const address = useAddressInView();
  const common = { className, "aria-current": active ? ("page" as const) : undefined };
  if (item.key === "wallet") {
    return address ? (
      <Link to="/w/$address" params={{ address }} {...common}>
        {children}
      </Link>
    ) : (
      <button type="button" onClick={openCheckWallet} aria-haspopup="dialog" className={`w-full ${className}`}>
        {children}
      </button>
    );
  }
  return (
    <Link to={item.to!} {...common}>
      {children}
    </Link>
  );
}

export function useActiveKey() {
  return useRouterState({ select: (s) => activeKey(s.location.pathname) });
}

/** Desktop sidebar list. */
export function SidebarLinks() {
  const active = useActiveKey();
  return (
    <ul className="flex flex-col gap-1">
      {NAV_ITEMS.map((item) => (
        <li key={item.key}>
          <NavLink
            item={item}
            active={active === item.key}
            className={`flex min-h-chip items-center gap-3 rounded-tile px-3 text-callout transition-colors ${active === item.key ? "bg-surface-2 font-semibold text-fg-1" : "font-regular text-fg-2 hover:bg-surface-1 hover:text-fg-1"}`}
          >
            <Icon name={item.icon} size={20} />
            {item.label}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

/** Mobile tab bar: Wallet, Check, Watch. */
export function TabLinks() {
  const active = useActiveKey();
  return (
    <ul className="flex h-tabbar items-stretch rounded-pill bg-surface-2 px-2">
      {NAV_ITEMS.map((item) => (
        <li key={item.key} className="flex flex-1">
          <NavLink
            item={item}
            active={active === item.key}
            className={`flex flex-1 flex-col items-center justify-center gap-1 rounded-pill text-footnote transition-colors focus-visible:outline-offset-[-2px] active:bg-surface-3 ${active === item.key ? "font-semibold text-fg-1" : "font-regular text-fg-2"}`}
          >
            <Icon name={item.icon} />
            {item.label}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

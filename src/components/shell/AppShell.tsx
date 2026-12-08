/**
 * App chrome for every app page: desktop sidebar from 1024 px, mobile bottom tab bar below that. The source-health
 * banner context lives here; each page places <SourceHealthSlot /> where its design puts the banner (under the page
 * header). The landing page does not use this shell. Appearance (Auto, Light, Dark) sits in the sidebar foot above
 * the wallet from 1024 px, and below that in a row after <main>, at the foot of every page (spacing: .app-page in
 * styles.css). From 1024 px How we calculate is the "?" at the right of each page's header (HelpLink.tsx).
 */
import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { SourceHealthProvider } from "../SourceHealthBanner";
import { SidebarWallet } from "../app/WalletMenu";
import { useAddressInView } from "../app/data/session";
import { AppearanceControl, AppearanceRow } from "./Appearance";
import { HelpLink } from "./HelpLink";
import { Logo } from "./Logo";
import { SidebarLinks, TabLinks } from "./NavLinks";

export function AppShell({ children }: { children: ReactNode }) {
  const address = useAddressInView();
  const start = useRouterState({ select: (s) => s.location.pathname === "/w" });
  return (
    <SourceHealthProvider>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-pill focus:bg-fg-1 focus:px-4 focus:py-2 focus:text-on-light"
      >
        Skip to content
      </a>
      <aside
        className="fixed inset-y-0 left-0 z-20 hidden w-sidebar flex-col gap-8 border-r border-hairline bg-bg px-4 py-6 lg:flex"
        aria-label="Sidebar"
      >
        <Link to="/" className="px-3" aria-label="Lowtide home">
          <Logo lazy />
        </Link>
        <nav aria-label="Main">
          <SidebarLinks />
        </nav>
        <div className="mt-auto flex flex-col gap-3" data-slot="sidebar-footer">
          <AppearanceControl className="w-full" testId="appearance-sidebar" />
          <SidebarWallet address={address} />
        </div>
      </aside>
      <div className="app-page relative lg:pl-sidebar">
        {start ? <HelpLink corner /> : null}
        <main
          id="main"
          className="app-main mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 pt-2 lg:px-8 lg:pt-6"
        >
          {children}
        </main>
        <AppearanceRow />
      </div>
      <nav aria-label="Tabs" className="tabbar-pos fixed inset-x-4 z-20 lg:hidden">
        <TabLinks />
      </nav>
    </SourceHealthProvider>
  );
}

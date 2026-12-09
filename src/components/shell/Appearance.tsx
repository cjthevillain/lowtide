/**
 * Appearance: Auto, Light or Dark, the app's one theme control (K1 B). From 1024 px it sits in the sidebar foot above
 * the wallet; below that it is a row at the foot of every app page. Auto follows the device's setting; with no pick
 * yet, Dark is the one checked.
 *
 * The server cannot know the pick (it lives in this device's storage), so the first HTML has no option checked; the
 * head script's data-pick on <html> styles the right one until the app's code runs (styles.css), then React takes it.
 */
import { useSyncExternalStore, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Logo } from "./Logo";
import { Icon } from "@/components/Icon";
import { currentPick, setThemePick, subscribePick, type ThemePick } from "@/lib/theme";
import { Segmented } from "../app/ui/primitives";

const OPTIONS: { value: ThemePick; label: string; icon: ReactNode }[] = [
  { value: "auto", label: "Auto", icon: <Icon name="auto" size={16} /> },
  { value: "light", label: "Light", icon: <Icon name="sun" size={16} /> },
  { value: "dark", label: "Dark", icon: <Icon name="moon" size={16} /> },
];

function usePick(): ThemePick | null {
  return useSyncExternalStore(
    subscribePick,
    () => currentPick() ?? "dark",
    () => null,
  );
}

export function AppearanceControl({ className = "", testId }: { className?: string; testId?: string }) {
  const pick = usePick();
  return (
    <Segmented
      label="Appearance"
      value={pick}
      onChange={setThemePick}
      options={OPTIONS}
      className={className}
      data-testid={testId}
      data-appearance=""
      data-ready={pick === null ? undefined : ""}
    />
  );
}

/**
 * Below 1024 px: the foot of every app page, after <main> and over the tab bar's clearance: the lockup as a home link
 * (phones show it nowhere else), 8 px, "How we calculate" (the "?" in the header from 1024 px), then 4 px, then the
 * Appearance row. On a short page it sits at the
 * foot of the screen, 16 px under the credit; while the page loads it waits out of sight, so a page settling after it
 * loads never moves it on screen (see .app-page in styles.css). A footer landmark, so nothing on the page sits outside
 * one.
 */
export function AppearanceRow() {
  return (
    <footer className="app-foot mx-auto flex w-full max-w-[1200px] flex-col gap-1 px-4 sm:max-w-[632px] lg:hidden">
      <Link
        to="/"
        aria-label="Lowtide home"
        className="mb-1 inline-flex min-h-11 items-center self-start"
        data-testid="foot-home"
      >
        <Logo height={28} />
      </Link>
      <Link
        to="/"
        hash="how-we-calculate"
        className="inline-flex min-h-chip items-center gap-1 self-start text-callout font-semibold text-accent"
        data-testid="foot-how"
      >
        How we calculate
        <Icon name="arrow" size={18} className="lt-nudge" />
      </Link>
      <div className="flex items-center justify-between gap-4" data-testid="appearance-row">
        <span className="shrink-0 text-[14px] leading-5 text-fg-3" aria-hidden>
          Appearance
        </span>
        {/* 240 px, narrower only on the smallest phones so the row never scrolls sideways. */}
        <AppearanceControl className="min-w-0 max-w-60 flex-1" testId="appearance-foot" />
      </div>
    </footer>
  );
}

/**
 * Keeps the theme right after hydration, on every page (the head script set it for the first paint): Auto follows the
 * device live, a pick made in another tab follows here, and a move to or from a share page re-applies it. Kept apart
 * from the Appearance control so the landing does not load the control's code.
 */
import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { applyTheme, watchTheme } from "@/lib/theme";

export function useThemeSync(): void {
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    applyTheme(path);
  }, [path]);
  useEffect(() => watchTheme(() => window.location.pathname), []);
}

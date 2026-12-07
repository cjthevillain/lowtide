import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import "@/components/shell/route-focus";

/**
 * From 1280 px Esc closes the side panel, as its Close button does, and the focus goes back to the token's row. Not
 * while a sheet is open (it takes Esc itself) or a field, slider or menu has the keys.
 */
export function usePanelEscape(wide: boolean, address: string, mint: string) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!wide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (document.querySelector("dialog[open]")) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [role='menu'], [role='listbox']"))
        return;
      e.preventDefault();
      void navigate({ to: "/w/$address", params: { address }, state: { focusRow: mint } });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [wide, address, mint, navigate]);
}

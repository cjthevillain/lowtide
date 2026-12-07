/**
 * "Show me on a wallet": the wallet last in view in this tab (else the example basket), with the 3-step guide from
 * step 1. The ask stays in this tab's memory; the address bar shows the plain wallet link.
 */
import type { MouseEvent } from "react";
import { Link } from "@tanstack/react-router";
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import { useSession } from "@/components/app/data/session";
import { askForGuide } from "@/components/app/guide/state";
import { ArrowIcon } from "@/components/landing/SeaParts";

export function GuideLink() {
  const address = useSession((s) => s.walletInView) ?? EXAMPLE_ADDRESS;
  const onClick = (e: MouseEvent) => {
    // A new tab or window opens the plain wallet page.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    askForGuide(address);
  };
  return (
    <Link to="/w/$address" params={{ address }} onClick={onClick} className="hw-guide">
      Show me on a wallet
      <ArrowIcon className="lt-nudge" />
    </Link>
  );
}

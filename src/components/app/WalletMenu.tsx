/**
 * The wallet chip (phone header and sidebar foot) and its menu: copy the address, check another wallet, connect or
 * disconnect. "Read-only" until a wallet app connects this same address. The menu (and the connect code behind it)
 * loads on the first tap; pointing at the chip starts loading it.
 */
import { Suspense, lazy, useState } from "react";
import { Link } from "@tanstack/react-router";
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { shortAddress } from "@/lib/format";
import { useSession } from "./data/session";
import { useMountedOnce } from "./ui/lazy";
import { WalletAvatar, buttonClass } from "./ui/primitives";

const loadMenu = () => import("./WalletMenuSheet");
const WalletMenuSheet = lazy(loadMenu);

/** The menu sheet, mounted from its first opening. */
function WalletMenu({ address, open, onClose }: { address: string; open: boolean; onClose: () => void }) {
  const mounted = useMountedOnce(open);
  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <WalletMenuSheet address={address} open={open} onClose={onClose} />
    </Suspense>
  );
}

/** "Read-only", "Connected" or "Example basket" for an address in view. */
export function useWalletMode(address: string): "example" | "connected" | "read-only" {
  const connected = useSession((s) => s.connected?.address ?? null);
  if (address === EXAMPLE_ADDRESS) return "example";
  return connected === address ? "connected" : "read-only";
}

export const MODE_WORD = { example: "Example basket", connected: "Connected", "read-only": "Read-only" } as const;

/** Phone header chip: avatar, short address, chevron. */
export function WalletChipButton({ address }: { address: string }) {
  const [open, setOpen] = useState(false);
  const mode = useWalletMode(address);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        onPointerEnter={() => void loadMenu()}
        onFocus={() => void loadMenu()}
        className="-ml-1 flex min-h-chip min-w-0 items-center gap-2 rounded-pill pl-1 pr-3 hover:bg-surface-2"
        aria-haspopup="dialog"
        data-testid="wallet-chip"
      >
        {mode === "example" ? <ExampleMark /> : <WalletAvatar />}
        <span className="truncate text-body font-medium text-fg-1">
          {mode === "example" ? "Example basket" : shortAddress(address)}
        </span>
        <span className="sr-only">{mode === "example" ? "" : ` ${MODE_WORD[mode]}`}, wallet menu</span>
        <Icon name="down" size={16} className="shrink-0 text-fg-2" strokeWidth={2} />
      </button>
      <WalletMenu address={address} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Sidebar foot (desktop): the wallet in view, or a connect button when there is none. */
export function SidebarWallet({ address }: { address: string | null }) {
  const [open, setOpen] = useState(false);
  const mode = useWalletMode(address ?? "");
  if (!address) {
    return (
      <div className="flex flex-col gap-2">
        <Link to="/w" className={buttonClass("quiet", "chip", "w-full")}>
          Check a wallet
        </Link>
      </div>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        onPointerEnter={() => void loadMenu()}
        onFocus={() => void loadMenu()}
        className="flex h-control w-full items-center gap-2 rounded-tile bg-surface-1 px-3 text-left hover:bg-surface-2"
        aria-haspopup="dialog"
        data-testid="sidebar-wallet"
      >
        {mode === "example" ? <ExampleMark /> : <WalletAvatar />}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-callout font-medium text-fg-1">
            {mode === "example" ? "Example basket" : shortAddress(address)}
          </span>
          <span className="text-footnote text-fg-2">{mode === "example" ? "Example amounts" : MODE_WORD[mode]}</span>
        </span>
        <span className="sr-only">, wallet menu</span>
        <Icon name="down" size={16} className="shrink-0 text-fg-2" strokeWidth={2} />
      </button>
      <WalletMenu address={address} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function ExampleMark() {
  return (
    <span
      aria-hidden
      className="flex size-8 shrink-0 items-center justify-center rounded-pill bg-surface-3 text-accent"
    >
      <Icon name="wallet" size={16} />
    </span>
  );
}

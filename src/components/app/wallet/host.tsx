/**
 * The wallet half of connect, loaded only after the first tap on a connect button. It mounts its own small React
 * root at the end of <body> (so it works from the landing page and every app page, and stays connected across
 * pages), runs wallet-adapter's WalletProvider and shows the connect sheet.
 *
 *  - Desktop and Android browsers: Wallet Standard wallets (Phantom, Solflare, Backpack...) are detected.
 *  - Android: Mobile Wallet Adapter is offered by WalletProvider ("Use a wallet app on this phone").
 *  - iOS: wallets cannot talk to Safari, so each wallet gets a link that opens this page in the wallet's own browser.
 *
 * Connecting reads the public address only. Nothing is signed here.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { WalletProvider, useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState, type Adapter, type WalletName } from "@solana/wallet-adapter-base";
import { Icon } from "@/components/Icon";
// Each wallet's own logo, as files from this origin (sources: src/assets/wallets/README.txt).
import phantomLogo from "@/assets/wallets/phantom.svg?url&no-inline";
import solflareLogo from "@/assets/wallets/solflare.svg?url&no-inline";
import backpackLogo from "@/assets/wallets/backpack.png?url&no-inline";
import { setConnected } from "../data/session";
import { Sheet } from "../ui/Sheet";
import { Spinner } from "../ui/primitives";
import type { ConnectOptions } from "./connect-options";

// ---------------------------------------------------------------- host state

let root: Root | null = null;
let state: { open: boolean; opts: ConnectOptions } = { open: false, opts: {} };
let disconnectFn: (() => Promise<void>) | null = null;
const listeners = new Set<() => void>();
const setState = (next: typeof state) => {
  state = next;
  listeners.forEach((f) => f());
};

export function openConnectSheet(opts: ConnectOptions) {
  if (!root) {
    const el = document.createElement("div");
    el.id = "lt-wallet-host";
    document.body.appendChild(el);
    root = createRoot(el);
    root.render(<Host />);
  }
  setState({ open: true, opts });
}

export async function disconnect() {
  await disconnectFn?.().catch(() => {});
}

function useHostState() {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => state,
  );
}

// ---------------------------------------------------------------- platforms and known wallets

type Platform = "ios" | "android" | "desktop";
function platform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

/** The three wallets we name, with their logos and the links that open this page inside each wallet's browser (iOS). */
const KNOWN = [
  {
    name: "Phantom",
    logo: phantomLogo,
    site: "https://phantom.app/",
    browse: (url: string, ref: string) =>
      `https://phantom.app/ul/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(ref)}`,
  },
  {
    name: "Solflare",
    logo: solflareLogo,
    site: "https://solflare.com/",
    browse: (url: string, ref: string) =>
      `https://solflare.com/ul/v1/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(ref)}`,
  },
  {
    name: "Backpack",
    logo: backpackLogo,
    site: "https://backpack.app/",
    browse: (url: string, ref: string) =>
      `https://backpack.app/ul/v1/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(ref)}`,
  },
] as const;

const MWA_NAME = "Mobile Wallet Adapter";
const EMPTY: Adapter[] = [];

// ---------------------------------------------------------------- the sheet

function Host() {
  return (
    <WalletProvider wallets={EMPTY} autoConnect={false} localStorageKey="lowtide.walletName">
      <ConnectSheet />
    </WalletProvider>
  );
}

function ConnectSheet() {
  const { open, opts } = useHostState();
  const { wallets, wallet, select, connect, connecting, publicKey, disconnect: walletDisconnect } = useWallet();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const where = useMemo(() => platform(), []);

  useEffect(() => {
    disconnectFn = walletDisconnect;
  }, [walletDisconnect]);

  // After select() the provider swaps the adapter; connect once it is the one we asked for.
  useEffect(() => {
    if (!pending || wallet?.adapter.name !== pending || connecting || publicKey) return;
    connect().catch((e: unknown) => {
      setPending(null);
      setError(
        e instanceof Error && /reject|cancel|closed/i.test(e.message)
          ? "The connection was cancelled in the wallet."
          : "That wallet did not connect. Try again, or paste an address instead.",
      );
    });
  }, [pending, wallet, connecting, publicKey, connect]);

  // Connected: keep the address for this tab and hand it back to the page. It runs again when the sheet reopens or a
  // wallet is chosen, so choosing the wallet that is already connected resolves at once instead of waiting for an
  // address change that will never come.
  useEffect(() => {
    if (!open || !pending || !publicKey || wallet?.adapter.name !== pending) return;
    const address = publicKey.toBase58();
    setConnected({ address, walletName: pending });
    const cb = opts.onConnected;
    setState({ open: false, opts: {} });
    queueMicrotask(() => {
      setPending(null);
      cb?.(address);
    });
  }, [open, opts, pending, publicKey, wallet]);

  const close = () => {
    setState({ open: false, opts: {} });
    setPending(null);
    setError(null);
  };

  const detected = wallets.filter(
    (w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable,
  );
  const detectedNames = new Set(detected.map((w) => w.adapter.name as string));
  const missing = KNOWN.filter((k) => !detectedNames.has(k.name));
  const pageUrl = typeof location === "undefined" ? "" : location.href;
  const origin = typeof location === "undefined" ? "" : location.origin;

  const choose = (name: WalletName) => {
    setError(null);
    setPending(name);
    select(name);
  };

  return (
    <Sheet open={open} onClose={close} title="Connect wallet" testId="connect-sheet">
      <ul className="flex flex-col gap-2" aria-label="Wallets">
        {detected.map((w) => (
          <li key={w.adapter.name}>
            <button
              type="button"
              onClick={() => choose(w.adapter.name)}
              disabled={!!pending}
              className="flex min-h-control w-full items-center gap-3 rounded-tile bg-surface-3 px-4 text-left hover:brightness-125 disabled:opacity-70"
            >
              <WalletLogo name={w.adapter.name} icon={w.adapter.icon} />
              <span className="flex-1 text-body font-regular text-fg-1">
                {w.adapter.name === MWA_NAME ? "Wallet app on this phone" : w.adapter.name}
              </span>
              <span className="flex items-center gap-2 text-footnote text-fg-2">
                {pending === w.adapter.name ? (
                  <>
                    <Spinner /> Connecting
                  </>
                ) : w.adapter.name === MWA_NAME ? (
                  "Android"
                ) : (
                  "Detected"
                )}
              </span>
            </button>
          </li>
        ))}
        {missing.map((k) =>
          where === "ios" ? (
            <li key={k.name}>
              <a
                href={k.browse(pageUrl, origin)}
                className="flex min-h-control w-full items-center gap-3 rounded-tile bg-surface-3 px-4 hover:brightness-125"
              >
                <WalletLogo name={k.name} />
                <span className="flex-1 text-body font-regular text-fg-1">{k.name}</span>
                <span className="flex items-center gap-1 text-footnote text-fg-2">
                  Open in app <Icon name="forward" size={16} />
                </span>
              </a>
            </li>
          ) : (
            <li key={k.name}>
              <a
                href={k.site}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-control w-full items-center gap-3 rounded-tile bg-surface-3 px-4 hover:brightness-125"
              >
                <WalletLogo name={k.name} />
                <span className="flex-1 text-body font-regular text-fg-1">{k.name}</span>
                <span className="text-footnote text-fg-2">Not installed</span>
              </a>
            </li>
          ),
        )}
      </ul>
      {where === "ios" && missing.length ? (
        <p className="text-footnote text-fg-2">
          On iPhone, wallets connect inside their own app. The link opens Lowtide there.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="flex items-start gap-2 text-footnote text-down">
          <Icon name="warning" size={16} className="mt-px shrink-0" />
          {error}
        </p>
      ) : null}
      {opts.onPasteInstead ? (
        <button
          type="button"
          onClick={() => {
            const cb = opts.onPasteInstead;
            close();
            cb?.();
          }}
          className="mx-auto min-h-chip rounded-pill px-4 text-callout font-semibold text-accent hover:bg-surface-3"
        >
          Paste an address instead
        </button>
      ) : null}
      <p className="text-center text-footnote text-fg-2">
        Connecting reads your address only. Lowtide never asks you to sign.
      </p>
    </Sheet>
  );
}

/**
 * A wallet's 32 px tile: the icon the wallet gives itself when it has one, else our copy of a known wallet's logo, else
 * the wallet's first letter (a wallet we do not know that gives no icon). The tile is behind every icon in both
 * themes, so detected icons and our copies look like one set; in light it has the logo ring.
 */
function WalletLogo({ name, icon }: { name: string; icon?: string }) {
  const src = icon || KNOWN.find((k) => k.name === name)?.logo;
  if (!src) return <WalletInitial name={name} />;
  return (
    <img
      src={src}
      alt=""
      width={32}
      height={32}
      decoding="async"
      className="lt-logo-ring size-8 shrink-0 rounded-tile bg-surface-1"
    />
  );
}

function WalletInitial({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="lt-logo-ring flex size-8 shrink-0 items-center justify-center rounded-tile bg-surface-1 text-callout font-semibold text-fg-1"
    >
      {name.charAt(0)}
    </span>
  );
}

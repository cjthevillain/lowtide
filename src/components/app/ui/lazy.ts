/**
 * Parts that load only when they are needed (sheets, the wallet menu), so the first load of a page carries only what
 * it shows. A sheet mounts the first time it opens and stays mounted, so opening it again loads nothing.
 */
import { createElement, lazy, useState, type ComponentType } from "react";

/** True from the first time `open` is true. */
export function useMountedOnce(open: boolean): boolean {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  return mounted || open;
}

/** Run `fn` when the browser is idle (or after a short wait where there is no idle callback). */
export function whenIdle(fn: () => void): () => void {
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(fn, { timeout: 3000 });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = setTimeout(fn, 1500);
  return () => clearTimeout(id);
}

/**
 * A component whose code loads on first use, with `preload()` to start loading it early. Once loaded it renders
 * straight away (no Suspense fallback flash), as if it had been imported normally.
 */
export function preloadable<P extends object>(
  load: () => Promise<ComponentType<P>>,
): ComponentType<P> & { preload: () => Promise<unknown> } {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const preload = () =>
    (pending ??= load().then(
      (c) => (loaded = c),
      (e: unknown) => {
        pending = null; // a failed load (offline) is tried again next time
        throw e;
      },
    ));
  const Lazy = lazy(() => preload().then((c) => ({ default: c })));
  const C = (props: P) => createElement(loaded ?? Lazy, props);
  return Object.assign(C, { preload });
}

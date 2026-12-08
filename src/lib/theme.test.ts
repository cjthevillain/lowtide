import { afterEach, describe, expect, it, vi } from "vitest";
import {
  THEME_COLOR,
  THEME_HEAD_SCRIPT,
  THEME_KEY,
  pickOf,
  resolveTheme,
  themeColor,
  type Theme,
  type ThemePick,
} from "./theme";

type Case = { path: string; stored: string | null | "throws"; dark: boolean; theme: Theme; pick: ThemePick };

/** Path, stored pick and device: the theme and the pick the page shows. */
const CASES: Case[] = [
  // No key, a first visit: dark, whatever the device.
  { path: "/w", stored: null, dark: true, theme: "dark", pick: "dark" },
  { path: "/w", stored: null, dark: false, theme: "dark", pick: "dark" },
  { path: "/", stored: null, dark: false, theme: "dark", pick: "dark" },
  { path: "/how", stored: null, dark: false, theme: "dark", pick: "dark" },
  // Auto, picked: the device decides.
  { path: "/w", stored: "auto", dark: false, theme: "light", pick: "auto" },
  { path: "/w", stored: "auto", dark: true, theme: "dark", pick: "auto" },
  { path: "/", stored: "auto", dark: false, theme: "light", pick: "auto" },
  { path: "/how", stored: "auto", dark: true, theme: "dark", pick: "auto" },
  // Light or Dark, picked: the device never decides.
  { path: "/how", stored: "light", dark: true, theme: "light", pick: "light" },
  { path: "/how", stored: "dark", dark: false, theme: "dark", pick: "dark" },
  { path: "/", stored: "light", dark: true, theme: "light", pick: "light" },
  { path: "/w", stored: "dark", dark: false, theme: "dark", pick: "dark" },
  // Anything else stored reads as no key: dark.
  { path: "/watch", stored: "sepia", dark: false, theme: "dark", pick: "dark" },
  { path: "/w", stored: "Light", dark: false, theme: "dark", pick: "dark" },
  { path: "/w", stored: "", dark: false, theme: "dark", pick: "dark" },
  // A share page is always dark, whatever the pick or the device.
  { path: "/s/72", stored: "light", dark: false, theme: "dark", pick: "light" },
  { path: "/s/72", stored: "auto", dark: false, theme: "dark", pick: "auto" },
  { path: "/s/100", stored: null, dark: false, theme: "dark", pick: "dark" },
  // Storage that cannot be read: dark, whatever the device.
  { path: "/w", stored: "throws", dark: false, theme: "dark", pick: "dark" },
  { path: "/", stored: "throws", dark: false, theme: "dark", pick: "dark" },
];

/** Run the head script against a small stand-in for the page; returns what it left on <html> and the theme-color tag. */
function runHeadScript(c: Case, existingMeta = false) {
  const attrs: Record<string, string> = {};
  const style: { colorScheme?: string } = {};
  const appended: { name?: string; content?: string }[] = [];
  const meta: { name?: string; content?: string } | null = existingMeta
    ? { name: "theme-color", content: "#123456" }
    : null;
  const document = {
    documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v), style },
    querySelector: (sel: string) => (sel === 'meta[name="theme-color"]' ? (meta ?? appended[0] ?? null) : null),
    createElement: () => ({}) as { name?: string; content?: string },
    head: { appendChild: (el: { name?: string; content?: string }) => appended.push(el) },
  };
  const localStorage = {
    getItem: (k: string) => {
      if (c.stored === "throws") throw new Error("SecurityError");
      return k === THEME_KEY ? c.stored : null;
    },
  };
  const matchMedia = (q: string) => ({ matches: q === "(prefers-color-scheme: dark)" ? c.dark : false });
  new Function("document", "location", "localStorage", "matchMedia", THEME_HEAD_SCRIPT)(
    document,
    { pathname: c.path },
    localStorage,
    matchMedia,
  );
  return { attrs, style, meta: meta ?? appended[0], appended: appended.length };
}

describe("the theme resolver", () => {
  for (const c of CASES) {
    it(`${c.path}, stored ${String(c.stored)}, device ${c.dark ? "dark" : "light"}: ${c.theme}`, () => {
      const pick = c.stored === "throws" ? null : pickOf(c.stored);
      expect(resolveTheme(c.path, pick, () => c.dark)).toBe(c.theme);
    });
  }

  it("asks the device only on Auto", () => {
    const device = vi.fn(() => true);
    resolveTheme("/w", "light", device);
    resolveTheme("/s/50", "auto", device);
    resolveTheme("/w", null, device);
    expect(device).not.toHaveBeenCalled();
    resolveTheme("/w", "auto", device);
    expect(device).toHaveBeenCalledTimes(1);
  });

  it("light, dark and auto are kept; no key or anything else is Dark", () => {
    expect(pickOf("light")).toBe("light");
    expect(pickOf("dark")).toBe("dark");
    expect(pickOf("auto")).toBe("auto");
    for (const v of [null, undefined, "", "Auto", "Light", "DARK", "sepia"]) expect(pickOf(v)).toBe("dark");
  });

  it("bar colours: the app page is black, the landing, How we calculate and the share page #0C0D10, all #FAFAF7 in light", () => {
    expect(themeColor("dark", "/w")).toBe("#000000");
    expect(themeColor("dark", "/")).toBe("#0C0D10");
    expect(themeColor("dark", "/how")).toBe("#0C0D10");
    expect(themeColor("dark", "/howl")).toBe("#000000");
    expect(themeColor("dark", "/s/72")).toBe("#0C0D10");
    expect(themeColor("light", "/")).toBe("#FAFAF7");
    expect(themeColor("light", "/how")).toBe("#FAFAF7");
    expect(THEME_COLOR.app.light).toBe(THEME_COLOR.landing.light);
  });
});

describe("the head script", () => {
  for (const c of CASES) {
    it(`agrees with the resolver: ${c.path}, stored ${String(c.stored)}, device ${c.dark ? "dark" : "light"}`, () => {
      const out = runHeadScript(c);
      expect(out.attrs["data-theme"]).toBe(c.theme);
      expect(out.attrs["data-pick"]).toBe(c.pick);
      expect(out.style.colorScheme).toBe(c.theme);
      expect(out.meta?.name).toBe("theme-color");
      expect(out.meta?.content).toBe(themeColor(c.theme, c.path));
    });
  }

  it("reuses a theme-color tag that is already there", () => {
    const out = runHeadScript({ path: "/w", stored: "light", dark: true, theme: "light", pick: "light" }, true);
    expect(out.appended).toBe(0);
    expect(out.meta?.content).toBe("#FAFAF7");
  });

  it("falls back to dark on Auto when matchMedia itself throws", () => {
    const attrs: Record<string, string> = {};
    const document = {
      documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v), style: {} },
      querySelector: () => ({}),
      createElement: () => ({}),
      head: { appendChild: () => {} },
    };
    const matchMedia = () => {
      throw new Error("no matchMedia");
    };
    new Function("document", "location", "localStorage", "matchMedia", THEME_HEAD_SCRIPT)(
      document,
      { pathname: "/w" },
      { getItem: () => "auto" },
      matchMedia,
    );
    expect(attrs["data-theme"]).toBe("dark");
  });

  it("is one small expression with no line breaks and nothing from the URL in it", () => {
    expect(THEME_HEAD_SCRIPT).not.toMatch(/\n/);
    expect(THEME_HEAD_SCRIPT.length).toBeLessThan(800);
    expect(THEME_HEAD_SCRIPT).toMatch(/^\(function\(\)\{.*\}\)\(\)$/);
  });
});

describe("in the browser", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  /** A small stand-in page for applyTheme and setThemePick. */
  function stubPage(opts: {
    stored?: string | null;
    dark?: boolean;
    path?: string;
    storage?: "ok" | "throws";
    reduce?: boolean;
    transitions?: boolean;
    focused?: { getBoundingClientRect: () => { left: number; top: number; width: number; height: number } };
  }) {
    const store = new Map<string, string>();
    if (opts.stored) store.set(THEME_KEY, opts.stored);
    const attrs: Record<string, string> = {};
    const props: Record<string, string> = {};
    const style: { colorScheme?: string; setProperty: (k: string, v: string) => void } = {
      setProperty: (k, v) => (props[k] = v),
    };
    let meta: { name?: string; content?: string } | null = null;
    const startViewTransition = vi.fn((f: () => void) => f());
    const classes = new Set<string>();
    const swapClassAtFlush: boolean[] = [];
    const throws = () => {
      throw new Error("SecurityError");
    };
    vi.stubGlobal("window", {
      location: { pathname: opts.path ?? "/w" },
      innerWidth: 1440,
      innerHeight: 900,
      localStorage:
        opts.storage === "throws"
          ? { getItem: throws, setItem: throws, removeItem: throws }
          : {
              getItem: (k: string) => store.get(k) ?? null,
              setItem: (k: string, v: string) => store.set(k, v),
              removeItem: (k: string) => store.delete(k),
            },
      matchMedia: (q: string) => ({
        matches: q.includes("color-scheme") ? (opts.dark ?? true) : (opts.reduce ?? false),
      }),
    });
    vi.stubGlobal("document", {
      documentElement: {
        getAttribute: (k: string) => attrs[k] ?? null,
        setAttribute: (k: string, v: string) => (attrs[k] = v),
        style,
        classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) },
      },
      body: {
        get offsetWidth() {
          swapClassAtFlush.push(classes.has("lt-theme-swap"));
          return 390;
        },
      },
      activeElement: opts.focused ?? null,
      querySelector: () => meta,
      createElement: () => ({}),
      head: { appendChild: (el: { name?: string; content?: string }) => (meta = el) },
      ...(opts.transitions === false ? {} : { startViewTransition }),
    });
    return { store, attrs, style, props, meta: () => meta, startViewTransition, classes, swapClassAtFlush };
  }

  it("applies the stored pick, and the page follows a new pick, Auto kept in storage too", async () => {
    const page = stubPage({ stored: "light", dark: true });
    const t = await import("./theme");
    expect(t.applyTheme()).toBe("light");
    expect(page.attrs["data-theme"]).toBe("light");
    expect(page.style.colorScheme).toBe("light");
    expect(page.meta()?.content).toBe("#FAFAF7");
    const seen = vi.fn();
    t.subscribePick(seen);
    t.setThemePick("dark");
    expect(page.store.get(THEME_KEY)).toBe("dark");
    expect(page.attrs["data-theme"]).toBe("dark");
    expect(page.meta()?.content).toBe("#000000");
    t.setThemePick("auto");
    expect(page.store.get(THEME_KEY)).toBe("auto");
    expect(t.currentPick()).toBe("auto");
    expect(page.attrs["data-theme"]).toBe("dark");
    expect(seen).toHaveBeenCalledTimes(2);
  });

  it("no key on a light device: dark, with Dark shown as the pick; Auto then follows the device to light", async () => {
    const page = stubPage({ dark: false });
    const t = await import("./theme");
    expect(t.currentPick()).toBe("dark");
    expect(t.applyTheme()).toBe("dark");
    expect(page.attrs["data-pick"]).toBe("dark");
    expect(page.store.has(THEME_KEY)).toBe(false);
    t.setThemePick("auto");
    expect(page.store.get(THEME_KEY)).toBe("auto");
    expect(page.attrs["data-theme"]).toBe("light");
    expect(page.attrs["data-pick"]).toBe("auto");
  });

  it("swaps with transitions off for that one style update, and only when the theme changes", async () => {
    const page = stubPage({ stored: "dark", dark: true });
    const t = await import("./theme");
    t.applyTheme();
    expect(page.swapClassAtFlush).toEqual([true]);
    expect(page.classes.has("lt-theme-swap")).toBe(false);
    t.applyTheme();
    expect(page.swapClassAtFlush).toEqual([true]);
    t.setThemePick("light");
    expect(page.swapClassAtFlush).toEqual([true, true]);
    expect(page.classes.size).toBe(0);
  });

  it("storage that throws: dark, and a pick still works in this tab", async () => {
    const page = stubPage({ storage: "throws", dark: false });
    const t = await import("./theme");
    expect(t.currentPick()).toBeNull();
    expect(t.applyTheme()).toBe("dark");
    expect(page.attrs["data-pick"]).toBe("dark");
    expect(() => t.setThemePick("light")).not.toThrow();
    expect(page.attrs["data-theme"]).toBe("light");
  });

  it("opens a swap with a view transition, but not under reduced motion, without view transitions, or when nothing changes", async () => {
    let page = stubPage({ dark: true });
    let t = await import("./theme");
    t.applyTheme();
    t.setThemePick("light");
    expect(page.startViewTransition).toHaveBeenCalledTimes(1);
    t.setThemePick("light");
    expect(page.startViewTransition).toHaveBeenCalledTimes(1);

    vi.resetModules();
    page = stubPage({ dark: true, reduce: true });
    t = await import("./theme");
    t.applyTheme();
    t.setThemePick("light");
    expect(page.startViewTransition).not.toHaveBeenCalled();
    expect(page.attrs["data-theme"]).toBe("light");

    vi.resetModules();
    page = stubPage({ dark: true, transitions: false });
    t = await import("./theme");
    t.applyTheme();
    t.setThemePick("light");
    expect(page.attrs["data-theme"]).toBe("light");
  });

  it("the reveal starts at the focused control's centre, else the top-right corner, and reaches the farthest corner", async () => {
    let page = stubPage({
      dark: true,
      focused: { getBoundingClientRect: () => ({ left: 100, top: 800, width: 80, height: 40 }) },
    });
    let t = await import("./theme");
    t.applyTheme();
    t.setThemePick("light");
    expect(page.props).toEqual({
      "--lt-vt-x": "140px",
      "--lt-vt-y": "820px",
      "--lt-vt-r": `${Math.ceil(Math.hypot(1300, 820))}px`,
    });

    vi.resetModules();
    page = stubPage({ dark: true });
    t = await import("./theme");
    t.applyTheme();
    t.setThemePick("light");
    expect(page.props).toEqual({ "--lt-vt-x": "1440px", "--lt-vt-y": "0px", "--lt-vt-r": "1699px" });

    vi.resetModules();
    page = stubPage({ dark: true, reduce: true });
    t = await import("./theme");
    t.applyTheme();
    t.setThemePick("light");
    expect(page.props).toEqual({});
  });

  it("a share page stays dark with a light pick", async () => {
    const page = stubPage({ stored: "light", path: "/s/72" });
    const t = await import("./theme");
    expect(t.applyTheme("/s/72")).toBe("dark");
    expect(page.attrs["data-pick"]).toBe("light");
    expect(page.meta()?.content).toBe("#0C0D10");
  });
});

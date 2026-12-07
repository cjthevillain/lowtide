/**
 * Installing the app (it is a PWA: no store).
 *  - Android and desktop Chrome or Edge: the browser's own install prompt and menu entry.
 *  - iPhone and iPad: there is no install prompt, so a small, dismissible hint explains Share, then Add to Home
 *    Screen. It waits until the visitor scrolls past the hero, then stays, and never shows inside the installed app.
 *    A phone held sideways has too little height for it over the page: there it shows only while the footer is in
 *    view, and goes again when the footer leaves, so it never covers the hero. At most 420 wide, centred (CSS).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";

const DISMISSED = "lowtide:ios-install-hint";
const PHONE_LANDSCAPE = "(orientation: landscape) and (max-height: 500px)";

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function isStandalone(): boolean {
  return (
    matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function IosInstallHint() {
  // "off": not on the page. "shown". "waiting": a phone held sideways with the footer out of view: the hint is on the
  // page but hidden, so its room at the end is already there when the footer comes into view and the hint shows (a
  // jump straight to the end would otherwise find the last line under it until the next scroll).
  const [mode, setMode] = useState<"off" | "waiting" | "shown">("off");
  // While it is on the page, the page keeps room for it at the end, so the footer's last line can scroll clear of it.
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const onPage = mode !== "off";
  useLayoutEffect(() => {
    const el = ref.current;
    if (!onPage || !el) return;
    const measure = () => setRoom(Math.ceil(window.innerHeight - el.getBoundingClientRect().top) + 12);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [onPage]);
  const dismissed = useRef(false);
  useEffect(() => {
    try {
      if (!isIos() || isStandalone() || localStorage.getItem(DISMISSED)) return;
    } catch {
      return;
    }
    const sideways = matchMedia(PHONE_LANDSCAPE);
    let pastHero = false;
    let footerInView = false;
    const update = () =>
      setMode(
        dismissed.current
          ? "off"
          : sideways.matches
            ? footerInView
              ? "shown"
              : "waiting"
            : pastHero
              ? "shown"
              : "off",
      );
    const onScroll = () => {
      if (window.scrollY > window.innerHeight * 0.9) {
        pastHero = true;
        window.removeEventListener("scroll", onScroll);
        update();
      }
    };
    const footer = document.querySelector("footer");
    const io = footer
      ? new IntersectionObserver(([e]) => {
          footerInView = e?.isIntersecting ?? false;
          update();
        })
      : null;
    if (footer) io?.observe(footer);
    window.addEventListener("scroll", onScroll, { passive: true });
    sideways.addEventListener("change", update);
    return () => {
      window.removeEventListener("scroll", onScroll);
      io?.disconnect();
      sideways.removeEventListener("change", update);
    };
  }, []);
  if (!onPage) return null;
  const dismiss = () => {
    dismissed.current = true;
    setMode("off");
    try {
      localStorage.setItem(DISMISSED, "1");
    } catch {
      /* private mode: the hint just comes back next visit */
    }
  };
  return (
    <>
      {/* No transition: the room appears at once (reduced motion would otherwise give it a tiny one). */}
      <div className="lt-hint-room" aria-hidden="true" style={{ height: room, transition: "none" }} />
      <div
        className="lt-hint"
        role="dialog"
        aria-label="Add Lowtide to your Home Screen"
        ref={ref}
        data-testid="install-hint"
        style={mode === "waiting" ? { visibility: "hidden" } : undefined}
        aria-hidden={mode === "waiting" ? true : undefined}
        inert={mode === "waiting" ? true : undefined}
      >
        <img src="/brand/icon-192.png?v=3" alt="" width={40} height={40} loading="lazy" decoding="async" />
        <p>
          <b>Add Lowtide to your Home Screen.</b> Tap{" "}
          <Icon name="share" size={16} style={{ display: "inline", verticalAlign: "-3px" }} title="Share" /> Share, then
          Add to Home Screen.
        </p>
        <button type="button" onClick={dismiss} aria-label="Dismiss">
          <Icon name="close" size={20} />
        </button>
      </div>
    </>
  );
}

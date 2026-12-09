/**
 * Share: the card (square 1080 and wide 1200 x 630) from the server's share payload (`WalletReport.share`), scaled to
 * fit the sheet. It is the same card the share page's social image draws (ShareCardArt), so the sheet shows exactly
 * what gets posted. Sharing sends the sentence and the link to its share page ("/s/72"); the link carries the shape
 * ("sq=1" for square), so the page's social image is the card picked here. Where the browser can share (phones), the
 * buttons are Share and Copy text; elsewhere Copy link (the link alone) and Copy text (the sentence and the link).
 *
 * When the payload names the biggest leak, a switch under the preview adds it ("TED is 90% of the missing 25%."): on
 * by default, "off" remembered on this device. Toggling cross-fades the card and the shared text. Percentages and at
 * most one public token symbol: no amounts, no address. The card is always dark (it draws its own colours); the rest
 * of the sheet follows the theme.
 */
import { useState, type CSSProperties } from "react";
import { leakWords, type SharePayload } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { CARD_SIZE, ShareCardArt, shareCardText, type CardShape } from "@/components/share/ShareCardArt";
import { shareFacts, shareLinkPath, sharePct, shareSentence } from "../data/share";
import { setShareLeakOn, useShareLeakOn } from "../data/share-pref";
import { Sheet } from "../ui/Sheet";
import { Segmented, Toggle, buttonClass } from "../ui/primitives";
import { useMeasure } from "../ui/useMeasure";

const FADE = "transition-opacity duration-[160ms] ease-out";

/** The sheet's sub line: what is shared, and what is not. */
function subOf(named: boolean, symbol: string | null): string {
  if (!named) return "Only the percentage is shared. No amounts, no address.";
  return symbol
    ? "Percentages and one token name. No amounts, no address."
    : "Only percentages are shared. No amounts, no address.";
}

/**
 * Two texts in one grid cell: the active one shows, the other keeps its place (hidden from screen readers), so a
 * change of text never changes the height or the width and nothing below or above it moves.
 */
function Steady({
  on,
  texts,
  className = "",
  testId,
}: {
  on: boolean;
  texts: [string, string];
  className?: string;
  testId?: string;
}) {
  return (
    <span className="grid">
      {texts.map((t, i) => {
        const active = (i === 0) === on;
        return (
          <span
            key={i}
            aria-hidden={active ? undefined : true}
            data-testid={active ? testId : undefined}
            className={`col-start-1 row-start-1 ${className} ${FADE} ${active ? "opacity-100" : "opacity-0"}`}
          >
            {t}
          </span>
        );
      })}
    </span>
  );
}

/** The switch row under the preview: its label stays put, its sub says what it adds (or that it is off). */
function LeakSwitch({ payload, on }: { payload: SharePayload; on: boolean }) {
  const leak = payload.leak!;
  const label = leak.symbol ? "Name the biggest leak" : "Show the biggest leak";
  return (
    <div className="flex items-center gap-4" data-testid="share-leak-row">
      <div className="min-w-0 flex-1">
        <p className="text-callout font-regular text-fg-1">{label}</p>
        <p className="text-footnote text-fg-2">
          <Steady
            on={on}
            texts={[`Adds “${leakWords(leak, payload.pctReal).sentence}”`, "Off: only the % real is shared."]}
            className="text-pretty"
            testId="share-leak-sub"
          />
        </p>
      </div>
      <span className="flex shrink-0 items-center gap-3">
        <span aria-hidden className="text-footnote text-fg-2">
          <Steady on={on} texts={["On", "Off"]} className="text-right" />
        </span>
        <Toggle checked={on} onChange={setShareLeakOn} label={label} showState={false} />
      </span>
    </div>
  );
}

export function ShareSheet({
  open,
  onClose,
  payload,
}: {
  open: boolean;
  onClose: () => void;
  payload: SharePayload | null;
}) {
  const [shape, setShape] = useState<CardShape>("square");
  const [note, setNote] = useState<string | null>(null);
  const [ref, width] = useMeasure<HTMLDivElement>(342);
  const leakOn = useShareLeakOn();
  if (!payload) return null;
  const hasLeak = !!payload.leak && !payload.priceLag;
  const named = hasLeak && leakOn;
  const size = CARD_SIZE[shape];
  const scale = width / size.width;
  const textOf = (on: boolean) => `${shareSentence(payload, on)} Check yours on Lowtide.`;
  const text = textOf(named);
  // The shared link opens the share page for this percentage (its card is the social image): the same facts only.
  // `||`, not `??`: a VITE_SITE_URL built in as "" (an empty line in .env.local) must fall back to the page's origin.
  const link = () =>
    `${(import.meta.env.VITE_SITE_URL || window.location.origin).replace(/\/$/, "")}${shareLinkPath(payload, named, shape === "square")}`;
  const copy = async (what: "text" | "link" = "text") => {
    try {
      await navigator.clipboard.writeText(what === "link" ? link() : `${text} ${link()}`);
      setNote(what === "link" ? "Link copied. Paste it anywhere." : "Copied. Paste it anywhere.");
    } catch {
      setNote("Copying is blocked here. Select the sentence and copy it.");
    }
  };
  // The sheet only opens in the browser, so this reads the browser's own share support.
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const share = async () => {
    if (!canShare) return copy("link");
    try {
      await navigator.share({ title: "Lowtide", text, url: link() });
    } catch (e) {
      if ((e as Error).name !== "AbortError") await copy();
    }
  };
  // With a leak, both cards are drawn and cross-fade; without one, only the plain card.
  const variants = hasLeak ? [true, false] : [false];
  return (
    <Sheet
      open={open}
      onClose={() => {
        setNote(null);
        onClose();
      }}
      title={`Share ${sharePct(payload)}`}
      sub={
        hasLeak ? (
          <Steady on={named} texts={[subOf(true, payload.leak!.symbol), subOf(false, null)]} />
        ) : (
          subOf(false, null)
        )
      }
      testId="share-sheet"
    >
      <Segmented
        label="Card shape"
        value={shape}
        onChange={setShape}
        options={[
          { value: "square", label: "Square" },
          { value: "wide", label: "Wide" },
        ]}
      />
      {/* From 1024 the preview is as wide as the panel allows, but never so tall that the sheet stops fitting the
          screen: its height is capped at the screen height less 516 px (the rest of the sheet with the switch row,
          468, and 24 above and below), and its width follows from the card's shape. Phones keep the full width. */}
      <div
        ref={ref}
        className="w-full lg:mx-auto lg:w-[min(100%,max(calc(220px_*_var(--card-ratio)),calc((100dvh_-_516px)_*_var(--card-ratio))))]"
        style={{ "--card-ratio": size.width / size.height } as CSSProperties}
      >
        {/* The card stays dark in either theme: the preview shows what will be posted (the share page and link
            previews are dark too). */}
        <div
          data-theme="dark"
          data-testid="share-preview"
          role="img"
          aria-label={shareCardText(shareFacts(payload, named))}
          className="relative overflow-hidden rounded-tile"
          style={{ height: Math.round(size.height * scale) }}
        >
          {variants.map((v) => (
            <div
              key={String(v)}
              aria-hidden
              data-active={v === named ? "" : undefined}
              className={`absolute left-0 top-0 origin-top-left ${FADE} ${v === named ? "opacity-100" : "opacity-0"}`}
              style={{ width: size.width, height: size.height, transform: `scale(${scale})` }}
            >
              <ShareCardArt
                facts={shareFacts(payload, v)}
                shape={shape}
                id={`${shape}-${v ? "leak" : "plain"}`}
                testId={v === named ? "share-card" : "share-card-out"}
              />
            </div>
          ))}
        </div>
      </div>
      {hasLeak ? <LeakSwitch payload={payload} on={named} /> : null}
      <div className="grid">
        {variants.map((v) => (
          <p
            key={String(v)}
            aria-hidden={v === named ? undefined : true}
            data-testid={v === named ? "share-text" : undefined}
            className={`col-start-1 row-start-1 text-callout text-fg-2 ${FADE} ${v === named ? "opacity-100" : "opacity-0"}`}
          >
            {textOf(v)}
          </p>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        <button type="button" onClick={share} className={buttonClass("primary", "control", "w-full")}>
          <Icon name={canShare ? "share" : "link"} size={20} strokeWidth={2} />
          {canShare ? "Share" : "Copy link"}
        </button>
        <button type="button" onClick={() => copy("text")} className={buttonClass("secondary", "control", "w-full")}>
          <Icon name="copy" size={20} />
          Copy text
        </button>
        <p role="status" className="min-h-4 text-center text-footnote text-fg-2">
          {note}
        </p>
      </div>
    </Sheet>
  );
}

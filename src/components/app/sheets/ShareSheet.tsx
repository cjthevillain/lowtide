/**
 * Share: the percentage-only card (square 1080 and wide 1200 x 630), drawn in HTML and CSS from the server's share
 * payload (`WalletReport.share`), scaled to fit the sheet. Sharing sends the sentence and the link to its share page
 * ("/s/72"), whose social image is the same card: no amounts, no address. The card preview is a dark scope
 * (data-theme="dark"), so in the light theme it still shows the card as posted; the rest of the sheet follows the theme.
 */
import { useState } from "react";
import type { SharePayload } from "@/contracts/client";
import { CREDIT_TEXT } from "@/components/Attribution";
import { Icon } from "@/components/Icon";
import { moreTokensText, shareLinkPath, sharePct, shareSentence } from "../data/share";
import { Sheet } from "../ui/Sheet";
import { Segmented, buttonClass } from "../ui/primitives";
import { useMeasure } from "../ui/useMeasure";

type Shape = "square" | "wide";
const SIZE: Record<Shape, { w: number; h: number }> = { square: { w: 1080, h: 1080 }, wide: { w: 1200, h: 630 } };

export function ShareSheet({
  open,
  onClose,
  payload,
}: {
  open: boolean;
  onClose: () => void;
  payload: SharePayload | null;
}) {
  const [shape, setShape] = useState<Shape>("square");
  const [note, setNote] = useState<string | null>(null);
  const [ref, width] = useMeasure<HTMLDivElement>(342);
  if (!payload) return null;
  const size = SIZE[shape];
  const scale = width / size.w;
  const text = `${shareSentence(payload)} Check yours on Lowtide.`;
  // The shared link opens the share page for this percentage (its card is the social image): the same facts only.
  // `||`, not `??`: a VITE_SITE_URL built in as "" (an empty line in .env.local) must fall back to the page's origin.
  const link = () =>
    `${(import.meta.env.VITE_SITE_URL || window.location.origin).replace(/\/$/, "")}${shareLinkPath(payload)}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${text} ${link()}`);
      setNote("Copied. Paste it anywhere.");
    } catch {
      setNote("Copying is blocked here. Select the sentence and copy it.");
    }
  };
  const share = async () => {
    if (typeof navigator.share !== "function") return copy();
    try {
      await navigator.share({ title: "Lowtide", text, url: link() });
    } catch (e) {
      if ((e as Error).name !== "AbortError") await copy();
    }
  };
  return (
    <Sheet
      open={open}
      onClose={() => {
        setNote(null);
        onClose();
      }}
      title={`Share ${sharePct(payload)}`}
      sub="Only the percentage is shared. No amounts, no address."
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
      <div ref={ref} className="w-full">
        {/* The card stays dark in either theme: the preview shows what will be posted (the share page and link
            previews are dark too). */}
        <div
          data-theme="dark"
          data-testid="share-preview"
          className="relative overflow-hidden rounded-tile"
          style={{ height: Math.round(size.h * scale) }}
        >
          <div
            className="absolute left-0 top-0 origin-top-left"
            style={{ width: size.w, height: size.h, transform: `scale(${scale})` }}
          >
            <ShareCard payload={payload} shape={shape} />
          </div>
        </div>
      </div>
      <p className="text-callout text-fg-2" data-testid="share-text">
        {text}
      </p>
      <div className="flex flex-col gap-3">
        <button type="button" onClick={share} className={buttonClass("primary", "control", "w-full")}>
          <Icon name="share" size={20} strokeWidth={2} />
          Share
        </button>
        <button type="button" onClick={copy} className={buttonClass("secondary", "control", "w-full")}>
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

const ARC = "M9.5 45A26 26 0 1 1 54.5 45";

/** The big gauge on the card (the system arc, scaled). Static: a card is a picture. */
function CardGauge({ pct, size, label }: { pct: number; size: number; label: string }) {
  return (
    <div className="relative flex shrink-0 flex-col items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 64 64" className="absolute inset-0" aria-hidden>
        <path d={ARC} fill="none" stroke="#1a1a1d" strokeWidth={4.6} strokeLinecap="round" />
        {pct > 0 ? (
          <>
            <path
              d={ARC}
              pathLength={100}
              fill="none"
              stroke="rgb(98 224 255 / 0.16)"
              strokeWidth={7.2}
              strokeLinecap="round"
              strokeDasharray={`${pct} 200`}
            />
            <path
              d={ARC}
              pathLength={100}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth={4.6}
              strokeLinecap="round"
              strokeDasharray={`${pct} 200`}
            />
          </>
        ) : null}
      </svg>
      <span className="relative font-light leading-none tracking-[-0.04em] text-fg-1" style={{ fontSize: size * 0.42 }}>
        {label}
      </span>
      <span className="relative text-accent" style={{ fontSize: size * 0.09, marginTop: size * 0.02 }}>
        % real
      </span>
    </div>
  );
}

function Logos({ payload, size }: { payload: SharePayload; size: number }) {
  const more = moreTokensText(payload);
  if (!payload.logos.length && !more) return null;
  return (
    <div className="flex items-center" style={{ gap: size * 0.4 }}>
      <div className="flex">
        {payload.logos.map((src, i) => (
          <img
            key={src}
            src={src}
            alt=""
            width={size}
            height={size}
            referrerPolicy="no-referrer"
            className="rounded-pill bg-surface-3 object-cover"
            style={{ marginLeft: i ? -size * 0.22 : 0, boxShadow: `0 0 0 ${size * 0.05}px #000` }}
          />
        ))}
      </div>
      {more ? (
        <span className="text-fg-2" style={{ fontSize: size * 0.42 }}>
          {more}
        </span>
      ) : null}
    </div>
  );
}

function Cta({ scale }: { scale: number }) {
  return (
    // One line, as drawn: in the square card the sentence beside it takes the rest of the row.
    <span
      className="inline-flex shrink-0 items-center whitespace-nowrap rounded-pill bg-accent font-semibold text-on-light"
      style={{ height: 96 * scale, paddingInline: 44 * scale, gap: 16 * scale, fontSize: 36 * scale }}
    >
      Check yours
      <Icon name="arrow" size={32 * scale} strokeWidth={2.5} />
    </span>
  );
}

function Sentence({ payload, size }: { payload: SharePayload; size: number }) {
  const [lead] = shareSentence(payload).split(` ${sharePct(payload)}`);
  return (
    // Balanced, so a narrow row never leaves one short word ("is") alone on a line.
    <p className="font-light tracking-[-0.03em] text-balance text-fg-1" style={{ fontSize: size, lineHeight: 1.1 }}>
      {lead}
      <br />
      {sharePct(payload)} real.
    </p>
  );
}

export function ShareCard({ payload, shape }: { payload: SharePayload; shape: Shape }) {
  const label = payload.priceLag ? "≈100" : String(payload.pctReal);
  const pct = payload.priceLag ? 100 : payload.pctReal;
  const credit = (
    <span className="text-fg-2" style={{ fontSize: 22 }}>
      {CREDIT_TEXT}
    </span>
  );
  if (shape === "square") {
    return (
      <div
        className="flex h-full w-full flex-col bg-bg"
        style={{ padding: 72 }}
        data-testid="share-card"
        data-shape="square"
      >
        <div className="flex items-center justify-between">
          <img src="/brand/lockup.svg" alt="Lowtide" height={44} width={Math.round((561 / 160) * 44)} />
          {credit}
        </div>
        <div className="flex flex-1 items-center justify-center">
          <CardGauge pct={pct} size={500} label={label} />
        </div>
        <Logos payload={payload} size={64} />
        <div className="mt-8 flex items-end justify-between gap-8">
          <Sentence payload={payload} size={66} />
          <Cta scale={1} />
        </div>
      </div>
    );
  }
  return (
    <div
      className="flex h-full w-full items-center bg-bg"
      style={{ padding: "56px 64px 56px 72px", gap: 72 }}
      data-testid="share-card"
      data-shape="wide"
    >
      <CardGauge pct={pct} size={420} label={label} />
      <div className="flex h-full flex-1 flex-col justify-between">
        <img src="/brand/lockup.svg" alt="Lowtide" height={40} width={Math.round((561 / 160) * 40)} />
        <div className="flex flex-col gap-6">
          <Sentence payload={payload} size={72} />
          <Logos payload={payload} size={52} />
        </div>
        <div className="flex items-center justify-between gap-6">
          <Cta scale={0.75} />
          {credit}
        </div>
      </div>
    </div>
  );
}

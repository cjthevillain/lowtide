/**
 * Share: the percentage-only card (square 1080 and wide 1200 x 630) from the server's share payload
 * (`WalletReport.share`), scaled to fit the sheet. It is the same card the share page's social image draws
 * (ShareCardArt), so the sheet shows exactly what gets posted: no amounts, no address. Sharing sends the sentence and
 * the link to its share page ("/s/72"). The card is always dark (it draws its own colours); the rest of the sheet
 * follows the theme.
 */
import { useState } from "react";
import type { SharePayload } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { CARD_SIZE, ShareCardArt, type CardShape } from "@/components/share/ShareCardArt";
import { shareFacts, shareLinkPath, sharePct, shareSentence } from "../data/share";
import { Sheet } from "../ui/Sheet";
import { Segmented, buttonClass } from "../ui/primitives";
import { useMeasure } from "../ui/useMeasure";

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
  if (!payload) return null;
  const size = CARD_SIZE[shape];
  const scale = width / size.width;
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
          style={{ height: Math.round(size.height * scale) }}
        >
          <div
            className="absolute left-0 top-0 origin-top-left"
            style={{ width: size.width, height: size.height, transform: `scale(${scale})` }}
          >
            <ShareCardArt facts={shareFacts(payload)} shape={shape} />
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

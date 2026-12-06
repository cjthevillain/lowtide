/**
 * "A worked example": the example basket, read live (the landing's snapshot, live.tsx), as a receipt: On screen, the
 * two losses, If sold now; the gauge, the three-part bar and its legend. Until the snapshot is in, and if it fails,
 * every figure reads "Not available" and the gauge is empty; never a 0.
 */
import { NOT_AVAILABLE, type WalletReport } from "@/contracts/client";
import { listRows, networkFeePerSale, networkFeePerSaleUsd, networkFeeWords } from "@/components/app/data/report";
import { formatLoss, moneyShown } from "@/lib/format";
import { Credit } from "@/components/landing/CreditLine";
import { utcDay, utcTime } from "@/components/landing/format-time";
import { quotesIn, useLive, useLiveBusy, type Live } from "@/components/landing/live";
import { wholePct } from "@/components/landing/pct";
import { GapBar, money } from "@/components/landing/SeaParts";
import { barWeights, quotedAt } from "@/components/landing/sea-view";
import { GuideLink } from "./GuideLink";
import { legendPcts, noBuyersNote, slipsNote } from "./how-view";

const MOVES = "Its numbers move with the market.";

/** "The example basket, as read on 6 Dec 2026, 16:56 UTC. Its numbers move with the market." */
function readLine(report: Live<WalletReport>): string {
  if (report.state === "loading") return `The example basket, read live when this page loads. ${MOVES}`;
  if (report.state === "unavailable") return `The example basket. ${report.message}`;
  const r = report.data;
  if (!r.progress.complete) return `The example basket, read live: ${quotesIn(r)}. ${MOVES}`;
  const at = quotedAt(r);
  return `The example basket, as read on ${utcDay(at)}, ${utcTime(at)} UTC. ${MOVES}`;
}

/** The open-arc gauge, 168 across: a 270° track filled to the % real. Unknown: the track alone. */
function BigGauge({ pct, about }: { pct: number | null; about: boolean }) {
  const size = 168;
  const stroke = 6;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const track = circ * 0.75;
  const v = pct === null ? 0 : Math.max(0, Math.min(100, pct));
  const c = size / 2;
  return (
    <span className="hw-gauge">
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={c}
          cy={c}
          r={r}
          transform={`rotate(135 ${c} ${c})`}
          fill="none"
          stroke="var(--g-track)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${track.toFixed(1)} ${circ.toFixed(1)}`}
        />
        {pct === null || v === 0 ? null : (
          <circle
            cx={c}
            cy={c}
            r={r}
            transform={`rotate(135 ${c} ${c})`}
            fill="none"
            stroke="var(--g-value)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${((track * v) / 100).toFixed(2)} ${circ.toFixed(1)}`}
          />
        )}
      </svg>
      <span className="hw-gauge-t">
        {pct === null ? (
          <>
            <b aria-hidden="true">–</b>
            <span className="sg-sr">{NOT_AVAILABLE}</span>
          </>
        ) : (
          <b>
            {about ? "≈" : ""}
            {wholePct(v)}
          </b>
        )}
        <span>% real</span>
      </span>
    </span>
  );
}

/**
 * One receipt line: the label and the figure on a line, the note under them (across the row below 1024). A missing
 * figure reads "Not available" in plain ink, never in a loss colour.
 */
function Row(props: {
  kind: "total" | "slip" | "none";
  label: string;
  note: string;
  testId: string;
  value: string;
  missing: boolean;
}) {
  return (
    <div className={`hw-rc-row hw-rc-${props.kind}`}>
      <dt>{props.label}</dt>
      <dd className="hw-rc-v" data-testid={props.testId} data-missing={props.missing ? "" : undefined}>
        {props.value}
      </dd>
      <dd className="hw-rc-note">{props.note}</dd>
    </div>
  );
}

export function WorkedExample() {
  const { report } = useLive();
  const busy = useLiveBusy();
  const r = report.state === "ready" ? report.data : null;
  const t = r?.totals;
  // On screen − Price slips − No buyers = If sold now, to the cent as shown.
  const shown = t ? moneyShown(t) : null;
  const loss = (x: number | null | undefined) => (x == null ? NOT_AVAILABLE : formatLoss(x));
  const p = t?.pctReal;
  const pct = p?.value ?? null;
  const about = p && "priceLag" in p ? p.priceLag : false;
  const legend = legendPcts(r);
  const fee = r ? networkFeeWords(networkFeePerSale(r), networkFeePerSaleUsd(r)) : null;
  const ratio =
    shown && shown.ifSoldNow !== null && shown.onScreen !== null
      ? `${money(shown.ifSoldNow)} ÷ ${money(shown.onScreen)}`
      : NOT_AVAILABLE;
  return (
    <section
      id="example"
      className="hw-sec hw-card hw-ex"
      aria-labelledby="example-title"
      aria-busy={busy}
      data-testid="how-example"
    >
      <div className="hw-ex-head">
        <h2 id="example-title" className="hw-h2">
          A worked example
        </h2>
        <p className="hw-ex-read" data-testid="how-example-read">
          {readLine(report)}
        </p>
      </div>
      <p className="hw-tag hw-ex-tag">{r ? `Example basket · ${listRows(r).length} tokens` : "Example basket"}</p>
      <dl className="hw-rc">
        <Row
          kind="total"
          label="On screen"
          note="Each amount × its CoinGecko price"
          testId="how-on-screen"
          value={money(shown?.onScreen ?? null)}
          missing={shown?.onScreen == null}
        />
        <Row
          kind="slip"
          label="− Price slips as you sell"
          note={slipsNote(r)}
          testId="how-slips"
          value={loss(shown?.priceSlips)}
          missing={shown?.priceSlips == null}
        />
        <Row
          kind="none"
          label="− No buyers right now"
          note={noBuyersNote(r)}
          testId="how-no-buyers"
          value={loss(shown?.noBuyers)}
          missing={shown?.noBuyers == null}
        />
        <Row
          kind="total"
          label="= If sold now"
          note="Live Jupiter sell quotes for each whole amount"
          testId="how-if-sold"
          value={money(shown?.ifSoldNow ?? null)}
          missing={shown?.ifSoldNow == null}
        />
      </dl>
      <div className="hw-ex-gauge" data-testid="how-gauge">
        <BigGauge pct={report.state === "ready" ? pct : null} about={about} />
        <p className="hw-ratio">
          <b>{ratio}</b>
          <span>If sold now ÷ On screen</span>
        </p>
      </div>
      <GapBar weights={r ? barWeights(r) : null} className="hw-bar" />
      <ul className="hw-legend" aria-label="The bar, in parts of the screen value">
        <li className="hw-lg-k">
          <i aria-hidden="true" />
          Kept if sold now{legend ? ` ${legend.kept}%` : ""}
        </li>
        <li className="hw-lg-s">
          <i aria-hidden="true" />
          Price slips{legend ? ` ${legend.slips}%` : ""}
        </li>
        <li className="hw-lg-n">
          <i aria-hidden="true" />
          No buyers{legend ? ` ${legend.noBuyers}%` : ""}
        </li>
      </ul>
      <div className="hw-ex-foot">
        <p data-testid="how-ex-credit">
          {fee === null ? null : `Network fee on top: ${fee} per sale. `}
          <Credit />
        </p>
        <GuideLink />
      </div>
    </section>
  );
}

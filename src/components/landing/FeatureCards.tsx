/**
 * The three cards in "What it does" (S5), in the app's own format: the Delia token page, a $100 Check of Delia, and
 * Watch with its push. The token and Check cards draw the facts the page came with (feature-facts.ts: the server's
 * cached example answers, or the dated snapshot); the push uses the app's "no buyers" wording (sea-view.ts).
 */
import { SELLS_IN_FULL_LINE, type FeatureFacts } from "@/contracts/client";
import {
  formatPctChange,
  formatPrice,
  formatTokenAmount,
  formatUsd,
  formatUsdWhole,
  formatUtc,
  splitUsd,
  wholePctDown,
} from "@/lib/format";
import { curveCountOf } from "@/components/app/token/curve-note";
import { DotLine } from "@/components/DotLine";
import { LocalTime } from "@/components/app/ui/LocalTime";
import { useLive } from "./live";
import { Count, Logo, PillIcon, SeaMark, SeaPill, type CountText } from "./SeaParts";
import { tokenBySymbol } from "./sea-view";

/** The share that comes back, whole and rounded down, so it never reads more than came back. */
export const backPctWords = (pct: number) => `${wholePctDown(pct)}%`;

export function TokenCard({ facts: t }: { facts: FeatureFacts["token"] }) {
  const { report } = useLive();
  const logo = tokenBySymbol(report.state === "ready" ? report.data : null, t.symbol);
  const pill = <SeaPill facts={{ status: t.status, pct: t.pctReal, about: t.priceLag }} />;
  const amount = formatTokenAmount(t.amountRaw, t.decimals);
  return (
    <div className="sg-uicard sg-tokcard" data-testid="feature-token">
      <div className="sg-tok-pill-m sg-only-m">{pill}</div>
      <div className="sg-tok-head">
        <Logo token={logo ?? { logoUrl: null, symbol: t.name }} size={44} />
        <div className="sg-tok-name">
          <b>{t.name}</b>
          <DotLine
            testId="feature-token-sub"
            parts={[
              t.symbol,
              formatPrice(t.priceUsd),
              t.change24hPct === null ? null : (
                <em className={t.change24hPct < 0 ? "sg-red" : "sg-up-t"}>{formatPctChange(t.change24hPct)} in 24h</em>
              ),
            ]}
          />
        </div>
        <span className="sg-only-d">{pill}</span>
      </div>
      <p className="sg-uicard-title">What we see</p>
      <ul className="sg-reasons">
        {t.reasons.map(({ warn, text }) => (
          <li key={text}>
            <span className={warn ? "sg-rdot sg-rdot-w" : "sg-rdot"} aria-hidden="true" />
            {text}
          </li>
        ))}
      </ul>
      <p className="sg-uicard-foot">
        Example: {amount} {t.symbol} · {curveCountOf(t.curve.points, t.curve.noRoute)},{" "}
        <LocalTime iso={t.curve.at} utc={formatUtc(t.curve.at)} />
      </p>
    </div>
  );
}

/** "$95" and the dimmed ".84", for the count-up. */
function dollarsCents(v: number): CountText {
  const { whole, decimals } = splitUsd(Math.round(v * 100) / 100);
  return [whole, decimals];
}

const backTone = (pct: number) => (pct >= SELLS_IN_FULL_LINE ? "up" : pct > 0 ? "warn" : "down");

export function CheckCard({ facts: c, name, symbol }: { facts: FeatureFacts["check"]; name: string; symbol: string }) {
  const { report } = useLive();
  const logo = tokenBySymbol(report.state === "ready" ? report.data : null, symbol);
  const picked = c.rows.find((r) => r.putInUsd === c.selectedUsd) ?? c.rows[0]!;
  return (
    <div className="sg-uicard sg-chkcard" data-testid="feature-check">
      <div className="sg-chk-head">
        <p className="sg-uicard-title">Check before you buy</p>
        <span className="sg-chk-chip">
          <Logo token={logo ?? { logoUrl: null, symbol: name }} size={28} />
          {name}
        </span>
      </div>
      <div className="sg-seg" aria-hidden="true">
        {c.rows.map((r) => (
          <span key={r.putInUsd} className={r === picked ? "is-on" : ""}>
            {formatUsdWhole(r.putInUsd)}
          </span>
        ))}
      </div>
      <p className="sg-chk-k">Put in {formatUsdWhole(picked.putInUsd)} → you could get back</p>
      <div className="sg-chk-big">
        <b>
          <Count value={picked.backUsd} format={dollarsCents} />
        </b>
        <span className="sg-pill" data-tone={backTone(picked.pct)}>
          <PillIcon facts={{ status: "price_slips", pct: picked.pct }} />
          <span>{backPctWords(picked.pct)} comes back</span>
        </span>
      </div>
      <ul className="sg-chk-rows">
        {c.rows.map((r) => (
          <li key={r.putInUsd} className={r === picked ? "is-on" : ""}>
            <span className="sg-chk-s">{formatUsdWhole(r.putInUsd)}</span>
            <span className="sg-chk-track" aria-hidden="true">
              <i
                className={r.pct >= SELLS_IN_FULL_LINE ? "is-ok" : "is-slip"}
                style={{ width: `${(Math.round(Math.min(100, Math.max(0, r.pct)) * 10) / 10).toFixed(1)}%` }}
              />
            </span>
            <span className="sg-chk-v">
              {formatUsd(r.backUsd)} · {backPctWords(r.pct)}
            </span>
          </li>
        ))}
      </ul>
      <p className="sg-uicard-foot">
        If the price stays the same · Quoted <LocalTime iso={c.at} utc={formatUtc(c.at)} />
      </p>
    </div>
  );
}

const ALERTS: [string, boolean][] = [
  ["No buyers for a token I hold", true],
  ["Pool drops by half", true],
  ["Tokens leave this wallet", true],
  ["My % real falls below a line", false],
];

export function WatchCard({ alert }: { alert: string }) {
  return (
    <div className="sg-watch">
      <div className="sg-push" data-testid="push">
        <span className="sg-push-ic" aria-hidden="true">
          <SeaMark size={26} className="sg-mark-inv" />
        </span>
        <span className="sg-push-t">
          <span className="sg-push-top">
            <b>Lowtide</b>
            <span>now</span>
          </span>
          <span className="sg-push-msg">{alert}</span>
        </span>
      </div>
      <div className="sg-uicard sg-tellcard">
        <div className="sg-tell-head">
          <p className="sg-uicard-title">Tell me when</p>
          <span className="sg-tell-chip">Example alerts</span>
        </div>
        <ul className="sg-tell">
          {ALERTS.map(([label, on]) => (
            <li key={label}>
              {label}
              <span className={on ? "sg-tog is-on" : "sg-tog"} aria-hidden="true">
                <i />
              </span>
              <span className="sg-sr">{on ? "On" : "Off"}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * The landing's S3 "How it works": three steps, with live values from the example snapshot (live.tsx).
 */
import { useEffect, useRef, type ReactNode } from "react";
import { useCountUp } from "@/components/app/ui/motion";
import { NOT_AVAILABLE, type WalletReport } from "@/contracts/client";
import { SourceLine } from "../CreditLine";
import { utcDay, utcTime } from "../format-time";
import { quotesIn, useLive, type Live } from "../live";
import { ArcGauge, ArrowIcon, Cents, Kicker, SeaPill, pctRealWords } from "../SeaParts";
import { settle, useArmed } from "../sea-motion";
import { quotedAt, stepRows } from "../sea-view";

/** "3 Dec 2026, 16:37 UTC" for a ready snapshot; how far it is, or "Not available", otherwise. */
function quotedWords(report: Live<WalletReport>): string {
  if (report.state === "loading") return "live";
  if (report.state === "unavailable") return NOT_AVAILABLE;
  const r = report.data;
  if (!r.progress.complete) return quotesIn(r);
  const at = quotedAt(r);
  return `${utcDay(at)}, ${utcTime(at)} UTC`;
}

function MiniAsk() {
  return (
    <div className="sg-mini-ask" aria-hidden="true">
      <span className="sg-mini-ph">Paste a Solana address…</span>
      <span className="sg-mini-row">
        <span className="sg-mini-chip">Try the example</span>
        <span className="sg-mini-chip">Paste</span>
        <span className="sg-mini-go">
          <ArrowIcon size={14} />
        </span>
      </span>
    </div>
  );
}

function StepRows({ report }: { report: Live<WalletReport> }) {
  if (report.state !== "ready") {
    return (
      <div className="sg-art-card sg-steprows">
        {report.state === "loading" ? (
          [0, 1, 2].map((i) => (
            <span key={i} className="sg-steprow" aria-hidden="true">
              <span className="sg-skel" style={{ width: 70 }} />
              <span className="sg-skel" style={{ width: 110 }} />
            </span>
          ))
        ) : (
          <span className="sg-steprow">
            <b>{NOT_AVAILABLE}</b>
          </span>
        )}
      </div>
    );
  }
  return (
    <ul className="sg-art-card sg-steprows">
      {stepRows(report.data).map((r) => (
        <li key={r.key} className="sg-steprow">
          <b>{r.name}</b>
          <SeaPill facts={r.pill} />
        </li>
      ))}
    </ul>
  );
}

/** The step 3 gauge: it draws 0 → its % real (900 ms) when the card is fully in view, once (sea-motion useArmed). */
function StepGauge({ report }: { report: Live<WalletReport> }) {
  const r = report.state === "ready" ? report.data : null;
  const p = r?.totals.pctReal;
  const pct = report.state === "loading" ? null : (p?.value ?? null);
  const about = p && "priceLag" in p ? p.priceLag : false;
  const ref = useRef<HTMLDivElement>(null);
  const [phase, finish] = useArmed(ref, "full", (el) => el.closest(".sg-step") ?? el);
  const shown = useCountUp(phase === "run" && pct !== null ? pct : 0, 900, undefined, { from: 0, ease: settle });
  useEffect(() => {
    if (phase === "run" && pct !== null && shown === pct) finish();
  }, [phase, pct, shown, finish]);
  const drawn = pct === null || phase === "rest" ? pct : shown;
  return (
    <div className="sg-art-card sg-stepg" ref={ref}>
      {/* stroke 5 in the 56 viewBox, as in the mock-ups */}
      <ArcGauge pct={drawn} about={about} size={72} stroke={(5 * 72) / 56} className="sg-gauge-72" />
      <span className="sg-stepg-t">
        <b>
          {report.state === "loading" ? (
            <span className="sg-skel" style={{ width: 110 }} />
          ) : (
            <Cents usd={r?.totals.ifSoldNowUsd.value ?? null} />
          )}
        </b>
        <span>if sold now · {report.state === "loading" ? "…" : pctRealWords(pct, about)}</span>
      </span>
    </div>
  );
}

/** A step card: one of a row of three on desktop (100 ms apart), revealed on its own below 1024 where they stack. */
function Step({ n, tint, art, title, body }: { n: string; tint: string; art: ReactNode; title: string; body: string }) {
  return (
    <li className="sg-step" data-ri={Number(n) - 1} data-own="tablet" data-play="">
      <div className={`sg-step-art sg-tint-${tint}`}>{art}</div>
      <div className="sg-step-t">
        <span className="sg-step-n">{n}</span>
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
    </li>
  );
}

export function SeaHow() {
  const { report } = useLive();
  return (
    <section id="how-it-works" className="sg-sec sg-how" aria-labelledby="sg-how-title" data-testid="s3">
      <div className="sg-in">
        <div className="sg-head sg-head-c" data-reveal="group">
          <Kicker ri={0}>How it works</Kicker>
          <h2 id="sg-how-title" className="sg-h2" data-ri="1">
            Ask the market, not the price tag.
          </h2>
          <p className="sg-lead" data-ri="2">
            <span className="sg-only-d">
              Three steps. No account, nothing to sign. Paste any Solana address, or connect a wallet to look at your
              own.
            </span>
            <span className="sg-only-m">
              Three steps. No account, nothing to sign. Paste any address or connect a wallet.
            </span>
          </p>
        </div>
        <ol className="sg-steps" data-reveal="group">
          <Step
            n="01"
            tint="1"
            art={<MiniAsk />}
            title="Paste any address"
            body="Read-only. We look at public balances. Nothing to sign and no account."
          />
          <Step
            n="02"
            tint="2"
            art={<StepRows report={report} />}
            title="We ask for real sell quotes"
            body="Jupiter quotes selling all of each token. CoinGecko gives the screen price."
          />
          <Step
            n="03"
            tint="3"
            art={<StepGauge report={report} />}
            title="See what’s really there"
            body="One number for the wallet, a % real for each token, and the reasons in plain English."
          />
        </ol>
        <SourceLine className="sg-src sg-src-c">Example basket, quoted {quotedWords(report)}</SourceLine>
      </div>
    </section>
  );
}

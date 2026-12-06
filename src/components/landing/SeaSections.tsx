/**
 * The Sea glass landing sections S2, S3, S6 to S9 and the S11 footer (S10 was removed on 3 Dec).
 * S1 is SeaHero.tsx, S4 SeaApp.tsx, S5 SeaChapters.tsx.
 * Live values come from the example snapshot (live.tsx); the study figures from research.ts.
 * Motion: data-reveal and data-ri mark what reveals as it scrolls in (sea-motion.ts); the rest is in sea.css.
 * The S11 footer is F1 "Waterline" (chosen 4 Dec): links and the live "Low tide now" line, then the word cut by the water.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useCountUp } from "@/components/app/ui/motion";
import { NOT_AVAILABLE, type WalletReport } from "@/contracts/client";
import { formatLoss, moneyShown } from "@/lib/format";
import { Credit, SourceLine } from "./CreditLine";
import { utcDay, utcTime } from "./format-time";
import { quotesIn, useLive, useLiveBusy, type Live } from "./live";
import { NoScriptLine } from "./NoScript";
import { wholePct } from "./pct";
import { RESEARCH, RESEARCH_COUNT, RESEARCH_USD } from "./research";
import {
  ArcGauge,
  ArrowIcon,
  Cents,
  CheckIcon,
  Count,
  Kicker,
  PillIcon,
  SeaMark,
  SeaPill,
  money,
  pctRealWords,
} from "./SeaParts";
import { settle, useArmed } from "./sea-motion";
import { ShareCard, sharePct } from "./ShareCard";
import { exitDoorRows, quotedAt, stepRows } from "./sea-view";

/** "3 Dec 2026, 16:37 UTC" for a ready snapshot; how far it is, or "Not available", otherwise. */
function quotedWords(report: Live<WalletReport>): string {
  if (report.state === "loading") return "live";
  if (report.state === "unavailable") return NOT_AVAILABLE;
  const r = report.data;
  if (!r.progress.complete) return quotesIn(r);
  const at = quotedAt(r);
  return `${utcDay(at)}, ${utcTime(at)} UTC`;
}

// ---------------------------------------------------------------- S2 what we found

function RingSmall() {
  // 33.5% filled, neutral track: the study's % real (not a status).
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6" fill="none" stroke="var(--n-track)" strokeWidth="2.5" />
      <circle
        cx="8"
        cy="8"
        r="6"
        transform="rotate(-90 8 8)"
        fill="none"
        stroke="var(--t1)"
        strokeWidth="2.5"
        strokeDasharray="12.63 37.7"
      />
    </svg>
  );
}

export function SeaResearch() {
  const w = (v: number) => ({ flexGrow: v });
  return (
    <section id="research" className="sg-sec sg-research" aria-labelledby="sg-research-title" data-testid="s2">
      <div className="sg-in">
        <div className="sg-head sg-head-split" data-reveal="group">
          <div>
            <Kicker ri={0}>What we found</Kicker>
            <h2 id="sg-research-title" className="sg-h2" data-ri="1">
              In {RESEARCH.walletsPriced} real wallets, two thirds of the value wasn’t there.
            </h2>
          </div>
          <p className="sg-lead" data-ri="2">
            Wallet apps multiply your tokens by the last price. We asked for a real sell quote on every token in 40
            wallets, then added it all up.
          </p>
        </div>
        <div className="sg-rcard" data-testid="research" data-reveal="self">
          <div className="sg-rcard-top">
            <p className="sg-rcard-total">
              <b>{RESEARCH.onScreen}</b>
              <span className="sg-only-d">on screen, all {RESEARCH.walletsPriced} wallets added together</span>
              <span className="sg-only-m">on screen, {RESEARCH.walletsPriced} wallets together</span>
            </p>
            <span className="sg-rpill">
              <RingSmall />
              {RESEARCH.pctReal} real
            </span>
          </div>
          <div className="sg-rbar" aria-hidden="true">
            <i className="sg-bar-k" style={w(RESEARCH_USD.ifSoldNow)} />
            <i className="sg-bar-s" style={w(RESEARCH_USD.priceImpact)} />
            <i className="sg-bar-n" style={w(RESEARCH_USD.noRoute)} />
          </div>
          <dl className="sg-rlegend">
            <div style={w(RESEARCH_USD.ifSoldNow)}>
              <dt>
                <i className="sg-sq sg-bar-k" aria-hidden="true" />
                If sold now
              </dt>
              <dd className="sg-rv">{RESEARCH.ifSoldNow}</dd>
              <dd className="sg-rsub sg-only-d">What is really there</dd>
            </div>
            <div style={w(RESEARCH_USD.priceImpact)}>
              <dt>
                <i className="sg-sq sg-bar-s" aria-hidden="true" />
                <span className="sg-only-d">The price slips as you sell</span>
                <span className="sg-only-m">Price slips · {RESEARCH.priceImpactShare} of gap</span>
              </dt>
              <dd className="sg-rv sg-warn-t">−{RESEARCH.priceImpact}</dd>
              <dd className="sg-rsub sg-only-d">{RESEARCH.priceImpactShare} of the gap</dd>
            </div>
            <div style={w(RESEARCH_USD.noRoute)}>
              <dt>
                <i className="sg-sq sg-bar-n" aria-hidden="true" />
                <span className="sg-only-d">No buyers at all</span>
                <span className="sg-only-m">No buyers · {RESEARCH.noRouteShare} of gap</span>
              </dt>
              <dd className="sg-rv sg-down-t">−{RESEARCH.noRoute}</dd>
              <dd className="sg-rsub sg-only-d">{RESEARCH.noRouteShare} of the gap</dd>
            </div>
          </dl>
        </div>
        <dl className="sg-stats" data-reveal="group">
          <div data-ri="0" data-own="phone">
            <dt>
              <Count value={RESEARCH_COUNT.walletsPriced} format={(v) => String(Math.round(v))} />
            </dt>
            <dd>
              <span className="sg-only-d">real wallets of recent memecoin buyers, checked on {RESEARCH.measured}</span>
              <span className="sg-only-m">real wallets of recent memecoin buyers, checked {RESEARCH.measured}</span>
            </dd>
          </div>
          <div data-ri="1" data-own="phone">
            <dt>
              <Count value={RESEARCH_COUNT.medianPctReal} format={(v) => `${v.toFixed(1)}%`} />
            </dt>
            <dd>
              <span className="sg-only-d">
                real in the median wallet: what it would pay out, against what the screen said
              </span>
              <span className="sg-only-m">real in the median wallet</span>
            </dd>
          </div>
          <div data-ri="2" data-own="phone">
            <dt className="sg-down-t">
              <Count value={RESEARCH_COUNT.gapUsd} format={(v) => `$${Math.round(v).toLocaleString("en-US")}`} />
            </dt>
            <dd>
              <span className="sg-only-d">
                on screen across all {RESEARCH.walletsPriced} that would not have come back if sold
              </span>
              <span className="sg-only-m">
                on screen across all {RESEARCH.walletsPriced} that would not come back if sold
              </span>
            </dd>
          </div>
        </dl>
        <p className="sg-src">
          <span className="sg-only-d">
            {RESEARCH.citation} of recent memecoin buyers, added together ({RESEARCH.walletsSampled} sampled,{" "}
            {RESEARCH.walletsPriced} held priced tokens) ·{" "}
          </span>
          <span className="sg-only-m">
            {RESEARCH.citation} of recent memecoin buyers ({RESEARCH.walletsSampled} sampled) ·{" "}
          </span>
          <Credit />
        </p>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- S3 how it works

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
      {/* stroke 5 in the 56 viewBox, as in the mock-up */}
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
            Three steps. Nothing to sign.
          </h2>
          <p className="sg-lead" data-ri="2">
            <span className="sg-only-d">
              No account and no app to install. Paste any Solana address, or connect a wallet to look at your own.
            </span>
            <span className="sg-only-m">
              No account and no app to install. Paste any Solana address, or connect a wallet.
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
            body="Jupiter quotes your whole bag of each token. CoinGecko gives the screen price."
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

// ---------------------------------------------------------------- S6 a few more things

function ExitDoorArt() {
  const { report } = useLive();
  if (report.state !== "ready") {
    return (
      <div className="sg-exit">
        {report.state === "loading" ? (
          <span className="sg-skel" style={{ width: 160 }} />
        ) : (
          <span>{NOT_AVAILABLE}</span>
        )}
      </div>
    );
  }
  return (
    <ul className="sg-exit">
      {exitDoorRows(report.data).map((g) => (
        <li key={g.kind}>
          <span>{g.names}</span>
          <b data-kind={g.kind}>{g.label}</b>
        </li>
      ))}
    </ul>
  );
}

/** The list icons on tablet and phone, drawn as in the mock-up (20 px, stroke 1.6). */
function Icon({ kind }: { kind: "door" | "look" | "trash" | "clock" | "home" | "desk" }) {
  const p = {
    width: 20,
    height: 20,
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    "aria-hidden": true,
  };
  if (kind === "door")
    return (
      <svg {...p}>
        <path d="M5 17V4.5A1.5 1.5 0 0 1 6.5 3h7A1.5 1.5 0 0 1 15 4.5V17M3 17h14" />
        <circle cx="12" cy="10.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  if (kind === "look")
    return (
      <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6" fill="none" stroke="var(--ring)" strokeWidth="1.6" />
        <line x1="8" y1="4.8" x2="8" y2="8.8" stroke="var(--ring)" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="8" cy="11.2" r="0.9" fill="var(--ring)" />
      </svg>
    );
  if (kind === "trash")
    return (
      <svg {...p} strokeLinejoin="round">
        <path d="M4 6h12M8 6V4h4v2M5.5 6l.8 10h7.4l.8-10" />
      </svg>
    );
  if (kind === "clock")
    return (
      <svg {...p}>
        <circle cx="10" cy="10" r="6.5" />
        <path d="M10 6.5V10l2.5 1.5" />
      </svg>
    );
  if (kind === "home") return <SeaMark size={24} className="sg-mark-inv" />;
  return (
    <svg {...p}>
      <rect x="2.5" y="4" width="15" height="10" rx="2" />
      <path d="M7 17h6" />
    </svg>
  );
}

const MORE: {
  kind: Parameters<typeof Icon>[0]["kind"];
  title: string;
  titleM?: string;
  body: string;
  bodyM?: string;
  art: () => ReactNode;
}[] = [
  {
    kind: "door",
    title: "Exit door",
    body: "How much of each token you can sell before the price slips away.",
    art: () => <ExitDoorArt />,
  },
  {
    kind: "look",
    title: "Lookalikes flagged",
    body: "Same name or symbol as a bigger token, at a different address.",
    art: () => (
      <span className="sg-pill sg-pill-lg" data-tone="down">
        <PillIcon facts={{ status: "lookalike", pct: null }} size={24} />
        <span>Lookalike</span>
      </span>
    ),
  },
  {
    kind: "trash",
    title: "Clean-up",
    body: "Find empty token accounts and the SOL rent each one holds.",
    bodyM: `Find empty token accounts and the SOL rent each one holds. ${RESEARCH.emptyAccounts} of ${RESEARCH.tokenAccounts} were empty in our ${RESEARCH.walletsSampled}-wallet sample.`,
    art: () => (
      <div className="sg-clean">
        <p>
          <b>
            <Count value={RESEARCH_COUNT.emptyAccounts} format={(v) => Math.round(v).toLocaleString("en-US")} end />
          </b>{" "}
          of {RESEARCH.tokenAccounts}
        </p>
        <span className="sg-clean-bar" aria-hidden="true">
          <i style={{ width: `${((1251 / 1652) * 100).toFixed(1)}%` }} />
        </span>
        <small>token accounts in our {RESEARCH.walletsSampled}-wallet sample were empty</small>
      </div>
    ),
  },
  {
    kind: "clock",
    title: "Every number timed",
    body: "Each figure shows where it came from and when it was quoted.",
    art: () => (
      <div className="sg-timed">
        <Credit />
        <span className="sg-timed-t">
          <i aria-hidden="true" />
          17 quotes · 3 Dec 2026, 15:48 UTC
        </span>
      </div>
    ),
  },
  {
    kind: "home",
    title: "On your home screen",
    body: "Install it from the browser, no app store. iPhone alerts need iOS 16.4 or later.",
    art: () => (
      <div className="sg-home" aria-hidden="true">
        <span className="sg-home-app">
          <span className="sg-home-ic">
            <SeaMark size={42} className="sg-mark-inv" />
          </span>
          Lowtide
        </span>
        <span className="sg-home-add">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4">
            <rect x="1.5" y="1.5" width="11" height="11" rx="2.5" />
            <path d="M7 4.5v5M4.5 7h5" strokeLinecap="round" />
          </svg>
          Add to Home Screen
        </span>
      </div>
    ),
  },
  {
    kind: "desk",
    title: "Phone first, desktop too",
    titleM: "Desktop too",
    body: "A sidebar, a holdings table and a token panel on a big screen.",
    art: () => (
      <div className="sg-desk" aria-hidden="true">
        <span className="sg-desk-side">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="sg-desk-main">
          <i />
          <span>
            <i />
            <i data-tone="up" />
          </span>
          <span>
            <i />
            <i data-tone="warn" />
          </span>
          <span>
            <i />
            <i data-tone="down" />
          </span>
          <span>
            <i />
            <i data-tone="up" />
          </span>
        </span>
      </div>
    ),
  },
];

export function SeaMore() {
  return (
    <section className="sg-sec sg-more" aria-labelledby="sg-more-title" data-testid="s6">
      <div className="sg-in">
        <div className="sg-head sg-head-more" data-reveal="group">
          <h2 id="sg-more-title" className="sg-h2 sg-h2-sm" data-ri="0">
            A few more things.
          </h2>
          <p className="sg-lead sg-only-d" data-ri="1">
            Small parts that make the big number easier to trust.
          </p>
        </div>
        <ul className="sg-more-grid" data-reveal="group">
          {MORE.map((m, i) => (
            <li key={m.title} className="sg-more-card" data-kind={m.kind} data-ri={i}>
              <div className="sg-more-art sg-only-d">{m.art()}</div>
              <span className="sg-more-ic sg-only-m" data-kind={m.kind} aria-hidden="true">
                <Icon kind={m.kind} />
              </span>
              <div className="sg-more-t">
                <h3>
                  {m.titleM ? (
                    <>
                      <span className="sg-only-d">{m.title}</span>
                      <span className="sg-only-m">{m.titleM}</span>
                    </>
                  ) : (
                    m.title
                  )}
                </h3>
                <p>
                  {m.bodyM ? (
                    <>
                      <span className="sg-only-d">{m.body}</span>
                      <span className="sg-only-m">{m.bodyM}</span>
                    </>
                  ) : (
                    m.body
                  )}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- S7 share

export function SeaShare() {
  const { report } = useLive();
  const busy = useLiveBusy();
  const pct = sharePct(report.state === "ready" ? report.data : null);
  return (
    <section id="share" className="sg-sec sg-share" aria-labelledby="sg-share-title" data-testid="s7">
      <div className="sg-in">
        <div className="sg-share-card" data-reveal="self">
          <span className="sg-share-glow" aria-hidden="true" />
          <div className="sg-share-text" data-reveal="group">
            <Kicker ri={0}>Share</Kicker>
            <h2 id="sg-share-title" className="sg-h2 sg-h2-md" data-ri="1">
              Share the %, not the amounts.
            </h2>
            <p className="sg-lead" data-ri="2">
              <span className="sg-only-d">
                Your card shows one number. The link opens a page where friends can check their own wallet.
              </span>
              <span className="sg-only-m">
                One number on the card. No balances, no address. The link lets friends check their own wallet.
              </span>
            </p>
            <ul className="sg-bullets sg-bullets-acc sg-only-d" data-ri="3">
              {[
                "No balances and no address on the card",
                "Wide for X, square for chats",
                "The link is a Solana Action (Blink) too",
              ].map((t) => (
                <li key={t}>
                  <CheckIcon />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="sg-share-cards" data-reveal="group">
            <ShareCard pct={pct} variant="wide" ri={0} live busy={busy} />
            <span className="sg-only-d" data-ri="1">
              <ShareCard pct={pct} variant="square" live busy={busy} />
            </span>
            <ul className="sg-bullets sg-bullets-acc sg-only-m">
              {["Wide for X, square for chats", "The link is a Solana Action (Blink) too"].map((t) => (
                <li key={t}>
                  <CheckIcon />
                  {t}
                </li>
              ))}
            </ul>
            <p className="sg-share-cap">
              <span className="sg-only-d">Example cards from the example basket’s % real</span>
              <span className="sg-only-m">Example card from the example basket’s % real</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- S8 nothing hidden

function Receipt({ report }: { report: Live<WalletReport> }) {
  const busy = useLiveBusy();
  const r = report.state === "ready" ? report.data : null;
  const t = r?.totals;
  // On screen − Price slips − No buyers = If sold now, to the cent as shown.
  const shown = t ? moneyShown(t) : null;
  const loading = report.state === "loading";
  // The placeholders: 80 wide; below 390 the three money rows take 64, close to the loaded values, so the labels
  // wrap the same way loading and loaded.
  const v = (node: ReactNode, money = false) =>
    loading ? <span className={`sg-skel sg-skel-dk sg-rc-sk${money ? " sg-rc-sk-m" : ""}`} /> : node;
  const at = r ? quotedAt(r) : null;
  const p = t?.pctReal;
  const about = p && "priceLag" in p ? p.priceLag : false;
  const loss = (x: number | null | undefined) => (x == null ? NOT_AVAILABLE : formatLoss(x));
  return (
    <div className="sg-receipt sg-live" data-testid="receipt" data-reveal="group" aria-busy={busy}>
      <p className="sg-rc-head" data-ri="0">
        <span>Example basket</span>
        <span>
          {at && r?.progress.complete ? (
            <>
              <span className="sg-only-d">
                {utcDay(at)} · {utcTime(at)} UTC
              </span>
              <span className="sg-only-m">{utcTime(at)} UTC</span>
            </>
          ) : r ? (
            quotesIn(r)
          ) : loading ? (
            <span className="sg-rc-wait">Asking for live sell quotes…</span>
          ) : (
            NOT_AVAILABLE
          )}
        </span>
      </p>
      <dl className="sg-rc">
        <div data-ri="1">
          <dt>
            On screen<small className="sg-only-d">Your balance × the CoinGecko price</small>
          </dt>
          <dd>{v(money(shown?.onScreen ?? null), true)}</dd>
        </div>
        <div className="sg-rc-gap" data-ri="2">
          <dt>
            <i className="sg-dot-s" aria-hidden="true" />
            Price slips as you sell
          </dt>
          <dd className="sg-rc-slip">{v(loss(shown?.priceSlips), true)}</dd>
        </div>
        <div className="sg-rc-gap" data-ri="3">
          <dt>
            <i className="sg-dot-n" aria-hidden="true" />
            No buyers right now
          </dt>
          <dd className="sg-rc-none">{v(loss(shown?.noBuyers), true)}</dd>
        </div>
        {/* The dashed line draws first (sea.css), then If sold now and % real print under it. */}
        <div className="sg-rc-big sg-rc-rule">
          <dt data-ri="0" className="sg-rc-after">
            If sold now<small className="sg-only-d">Live Jupiter sell quotes for each whole bag</small>
          </dt>
          <dd data-ri="0" className="sg-rc-after">
            {v(money(shown?.ifSoldNow ?? null))}
          </dd>
        </div>
        <div className="sg-rc-big sg-rc-after" data-ri="1">
          <dt>
            % real<small className="sg-only-d">If sold now ÷ on screen</small>
          </dt>
          <dd className="sg-rc-pct">
            {v(p?.value == null ? NOT_AVAILABLE : `${about ? "≈" : ""}${Math.floor(p.value + 1e-9)}%`)}
          </dd>
        </div>
      </dl>
      {/* The parts are rounded so they add up to the total (largest remainder), so one line says both, at every width. */}
      <p className="sg-rc-note sg-rc-after" data-ri="2">
        Rounded to the cent. The parts add up to the total.
      </p>
      <NoScriptLine />
    </div>
  );
}

function Tick() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}
function Cross() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function SeaHidden() {
  const { report } = useLive();
  const link = (
    <Link to="/how" className="sg-link sg-link-band">
      Read how we calculate <ArrowIcon />
    </Link>
  );
  return (
    <section className="sg-sec sg-hidden" aria-labelledby="sg-hidden-title" data-testid="s8">
      <div className="sg-in">
        <div className="sg-band" data-reveal="self">
          <div className="sg-band-top">
            <div className="sg-band-text" data-reveal="group">
              <Kicker ri={0}>How we calculate</Kicker>
              <h2 id="sg-hidden-title" className="sg-h2 sg-h2-band" data-ri="1">
                Three numbers. Nothing hidden.
              </h2>
              <p className="sg-lead" data-ri="2">
                <span className="sg-only-d">
                  Every figure carries its source and the time it was quoted. These are estimates, not advice.
                </span>
                <span className="sg-only-m">
                  Every figure carries its source and the time it was quoted. Estimates, not advice.
                </span>
              </p>
              <span className="sg-only-d" data-ri="3">
                {link}
              </span>
            </div>
            <Receipt report={report} />
          </div>
          <div className="sg-dodont" data-reveal="group">
            <div className="sg-do" data-ri="0">
              <h3>We do</h3>
              <ul>
                <li>
                  <Tick />
                  Read your public balances
                </li>
                <li>
                  <Tick />
                  Show a quote for you to review
                </li>
              </ul>
            </div>
            <div className="sg-dont" data-ri="1">
              <h3>We don’t</h3>
              <ul>
                <li>
                  <Cross />
                  Ask you to sign anything
                </li>
                <li>
                  <Cross />
                  Keep a checked wallet past 10 minutes, unless you watch it
                </li>
              </ul>
            </div>
          </div>
          <span className="sg-only-m">{link}</span>
          <p className="sg-src sg-src-band">
            <Credit balances />
          </p>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- S9 questions

const FAQ: [string, string][] = [
  ["Is this advice?", "No. We show what the market would pay right now. What you do with that is up to you."],
  [
    "How accurate is it?",
    "Each value is a live sell quote with its time shown. Crypto moves every second, so treat it as a close estimate.",
  ],
  [
    "Why is it different from my wallet app?",
    "Wallet apps multiply your tokens by the last price. We ask what you would get if you sold your whole amount, which is often less.",
  ],
  ["What does “0% · Dead” mean?", "No sell route came back and no pool is worth trading."],
  [
    "Do you keep my address?",
    "A checked wallet’s report stays in memory for up to 10 minutes, then it’s gone. Watch keeps only the wallets you choose to watch.",
  ],
  [
    "Does it work on my phone?",
    "Yes. It runs in your browser and you can add it to your home screen. Alerts on iPhone need iOS 16.4 or later with the app added.",
  ],
];

/**
 * The answers open and close by height (grid rows 0fr ↔ 1fr, 280 ms) and fade in after 60 ms (sea.css); a closed
 * answer is hidden from screen readers and the keyboard (visibility). More than one can be open.
 */
function Faq() {
  const [open, setOpen] = useState<Set<number>>(() => new Set([0]));
  const uid = useId();
  return (
    <div className="sg-faq" data-reveal="self">
      {FAQ.map(([q, a], i) => {
        const on = open.has(i);
        return (
          <div key={q} className={on ? "sg-qa is-open" : "sg-qa"}>
            <h3>
              <button
                type="button"
                aria-expanded={on}
                aria-controls={`${uid}-a${i}`}
                id={`${uid}-q${i}`}
                onClick={() =>
                  setOpen((s) => {
                    const n = new Set(s);
                    if (n.has(i)) n.delete(i);
                    else n.add(i);
                    return n;
                  })
                }
              >
                <span>{q}</span>
                <span className="sg-qa-ic" aria-hidden="true">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <path d="M3.5 8h9" />
                    {/* The "+" bar folds away (scaleY 1 → 0) into the "−" when the answer opens. */}
                    <path className="sg-qa-v" d="M8 3.5v9" />
                  </svg>
                </span>
              </button>
            </h3>
            <div id={`${uid}-a${i}`} role="region" aria-labelledby={`${uid}-q${i}`} className="sg-qa-a">
              <div className="sg-qa-in">
                <p>{a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SeaQuestions() {
  return (
    <section id="faq" className="sg-sec sg-qs" aria-labelledby="sg-faq-title" data-testid="s9">
      <div className="sg-in sg-qs-in">
        <div className="sg-qs-head" data-reveal="group">
          <Kicker ri={0}>Questions</Kicker>
          <h2 id="sg-faq-title" className="sg-h2" data-ri="1">
            Good questions.
          </h2>
          <p className="sg-lead sg-only-d" data-ri="2">
            The short answers. The long ones live on the How we calculate page.
          </p>
          <Link to="/how" className="sg-link sg-only-d" data-ri="3">
            Read how we calculate <ArrowIcon />
          </Link>
        </div>
        <Faq />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- S11 footer: F1 "Waterline"

/**
 * "Low tide now: the example basket is 81% real · 16:37 UTC": the hero's snapshot (no call of its own), the % rounded
 * down. Shown once every quote is in. While it loads, or if it fails or has no %, the line keeps its height at opacity 0
 * and says nothing (never a 0). Without JavaScript it is not shown at all (NoScript.tsx).
 */
function TideNow() {
  const { report } = useLive();
  const r = report.state === "ready" && report.data.progress.complete ? report.data : null;
  const p = r?.totals.pctReal;
  if (!r || p?.value == null)
    return <p className="sg-wl-now" data-state="wait" data-testid="tide-now" aria-hidden="true" />;
  const about = "priceLag" in p ? p.priceLag : false;
  return (
    <p className="sg-wl-now" data-state="ready" data-testid="tide-now">
      <i className="sg-wl-dot" aria-hidden="true" />
      <span>
        Low tide now: the example basket is {about ? "≈" : ""}
        {wholePct(p.value)}% real · {utcTime(quotedAt(r))} UTC
      </span>
    </p>
  );
}

/**
 * One big "lowtide" cut by a waterline. Above the line it is text, read once; the copy below it, in the water, is decor
 * drawn by CSS (its letters at 22% are not text to read, so no contrast check counts them). Both copies rise into their
 * clips together as the footer comes in (data-reveal="word", sea-motion.ts and sea.css).
 * `page`: on How we calculate the section links lead back to the landing's sections.
 */
export function SeaFooter({ page = "landing" }: { page?: "landing" | "how" }) {
  const home = page === "landing" ? "" : "/";
  return (
    <footer className="sg-foot" data-testid="s11" data-reveal="word">
      <div className="sg-foot-in sg-foot-top">
        <nav className="sg-foot-nav" aria-label="Footer">
          <ul>
            <li>
              <Link to="/w">Check a wallet</Link>
            </li>
            <li>
              <Link to="/check">Check before you buy</Link>
            </li>
            <li>
              <Link to="/watch">Watch</Link>
            </li>
            <li>
              <a href={`${home}#share`}>Share</a>
            </li>
          </ul>
          <ul className="sg-foot-learn">
            <li>
              <Link to="/how">How we calculate</Link>
            </li>
            <li>
              <a href={`${home}#research`}>What we found</a>
            </li>
            <li>
              <a href={`${home}#faq`}>Questions</a>
            </li>
          </ul>
        </nav>
        <TideNow />
      </div>
      <div className="sg-wl-clip" data-testid="wl-clip">
        <p className="sg-wl-word sg-wl-ink">lowtide</p>
      </div>
      <div className="sg-wl-water" data-testid="wl-water">
        <div className="sg-wl-strip" aria-hidden="true">
          <span className="sg-wl-word sg-wl-glass" />
        </div>
        <div className="sg-foot-in sg-wl-credits">
          <p>
            <Credit balances />
          </p>
          <p>Estimates only. Not advice.</p>
        </div>
      </div>
    </footer>
  );
}

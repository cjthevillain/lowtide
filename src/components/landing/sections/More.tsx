/**
 * The landing's S6 "A few more things": tiles for the smaller parts that make the big number easier to trust.
 */
import type { ReactNode } from "react";
import { NOT_AVAILABLE } from "@/contracts/client";
import { formatNumber } from "@/lib/format";
import { LocalTime } from "@/components/app/ui/LocalTime";
import { Credit } from "../CreditLine";
import { useLive } from "../live";
import { EMPTY_ACCOUNT_SHARE, RESEARCH, RESEARCH_COUNT } from "../research";
import { Count, PillIcon, SeaMark } from "../SeaParts";
import { exitDoorRows } from "../sea-view";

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

/** The list icons on tablet and phone, drawn as in the mock-ups (20 px, stroke 1.6). */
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
    title: "Clean sale",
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
    bodyM: `Find empty token accounts and the SOL rent each one holds. ${RESEARCH.emptyAccounts} of ${RESEARCH.tokenAccounts} were empty in the wallets we checked.`,
    art: () => (
      <div className="sg-clean">
        <p>
          <b>
            <Count value={RESEARCH_COUNT.emptyAccounts} format={(v) => formatNumber(Math.round(v))} end />
          </b>{" "}
          of {RESEARCH.tokenAccounts}
        </p>
        <span className="sg-clean-bar" aria-hidden="true">
          <i style={{ width: `${(EMPTY_ACCOUNT_SHARE * 100).toFixed(1)}%` }} />
        </span>
        <small>token accounts in the wallets we checked were empty</small>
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
          17 quotes · <LocalTime iso="2026-12-03T15:48:00Z" utc="3 Dec 2026, 15:48 UTC" />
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

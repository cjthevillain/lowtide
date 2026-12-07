/**
 * "Where this data came from": what fed the screen in view and how fresh it is. One tile per outside source with its
 * status (health first, then freshness), when it was read against its refresh target, any problem the server
 * reported (with Retry), and what this screen used it for. Opened from the freshness label or the credit's Sources
 * link; loaded on first open. Built from the payloads already on screen: it makes no calls of its own.
 */
import { Link } from "@tanstack/react-router";
import { SOURCE_LABEL } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { Icon } from "@/components/Icon";
import { healthWords } from "@/components/SourceHealthBanner";
import { formatAgo } from "@/lib/format";
import {
  sourceMeta,
  sourcePill,
  sourcesModel,
  usedForSentence,
  worstRowFreshness,
  type SourceRow,
  type SourcesInput,
} from "../data/sources";
import { useNow } from "../ui/motion";
import { Sheet } from "../ui/Sheet";
import { Pill } from "../ui/primitives";

export function SourcesSheet({
  open,
  onClose,
  input,
  onRefresh,
  onRetry,
}: {
  open: boolean;
  onClose: () => void;
  input: SourcesInput;
  /** The freshness label's Refresh, for the out-of-date banner. */
  onRefresh?: () => void;
  /** The page's Retry for a source that is not ok (the source-health banner's). */
  onRetry?: (() => void) | null;
}) {
  const now = useNow();
  const model = sourcesModel(input);
  // A recorded example says when it was recorded; there is nothing newer to fetch for it.
  const refresh = model.example?.recordedAt ? undefined : onRefresh;
  const stale = now > 0 && worstRowFreshness(model.rows, now, model.at) === "stale";
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Where this data came from"
      sub="What fed this screen, and how fresh it is."
      testId="sources"
      wide
    >
      {model.example ? (
        <p className="flex items-center gap-2 text-footnote text-fg-2" data-testid="sources-example">
          <span className="inline-flex h-6 shrink-0 items-center rounded-pill bg-surface-3 px-2 font-semibold text-fg-1">
            Example
          </span>
          <span>{model.example.label}</span>
        </p>
      ) : null}
      {stale ? (
        <div className="flex items-center gap-2 rounded-tile bg-warn-tint py-1 pl-4 pr-1" data-testid="sources-stale">
          <span aria-hidden className="size-1.5 shrink-0 rounded-pill bg-warn" />
          <p className="flex-1 py-3 text-callout text-warn">These numbers are from {formatAgo(model.at, now)}.</p>
          {refresh ? (
            <button
              type="button"
              onClick={refresh}
              className="inline-flex min-h-chip shrink-0 items-center gap-1.5 rounded-pill px-3 text-callout font-regular text-fg-1 hover:bg-surface-3"
            >
              <Icon name="refresh" size={16} />
              Refresh
            </button>
          ) : null}
        </div>
      ) : null}
      <ul className="flex flex-col gap-2">
        {model.rows.map((row) => (
          <SourceTile key={row.source} row={row} now={now} at={model.at} onRetry={onRetry ?? null} />
        ))}
      </ul>
      {/* One row from 390 px; on narrower phones the link goes under the credit (each stays on one line). */}
      <div className="flex flex-wrap items-center justify-between gap-x-2" data-testid="sources-foot">
        <Attribution quotes={false} className="whitespace-nowrap" />
        <Link
          to="/how"
          onClick={onClose}
          className="-mx-2 inline-flex min-h-chip shrink-0 items-center gap-1 whitespace-nowrap rounded-pill px-2 text-callout font-semibold text-accent hover:bg-surface-3"
        >
          How we calculate
          <Icon name="arrow" size={16} className="lt-nudge" />
        </Link>
      </div>
    </Sheet>
  );
}

const PROBLEM_TONE = { down: "bg-down-tint text-down", warn: "bg-warn-tint text-warn" } as const;

function SourceTile({
  row,
  now,
  at,
  onRetry,
}: {
  row: SourceRow;
  now: number;
  /** The screen's snapshot time: the pill reads Live while a refresh couldn't bring anything newer. */
  at: string;
  onRetry: (() => void) | null;
}) {
  const pill = sourcePill(row, now, at);
  const h = row.health;
  const problem = h && h.status !== "ok" && h.status !== "unknown" ? h : null;
  // The server's CoinGecko key is missing or turned down: asking again changes nothing until it is fixed.
  const keyProblem = h?.keyStatus === "missing" || h?.keyStatus === "rejected";
  return (
    <li className="flex flex-col gap-2 rounded-tile bg-surface-1 p-4" data-testid={`source-${row.source}`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-body font-semibold text-fg-1">{SOURCE_LABEL[row.source]}</h3>
        <Pill tone={pill.tone} data-testid="source-pill">
          {pill.text}
        </Pill>
      </div>
      <p className="text-footnote tabular-nums text-fg-2" data-testid="source-meta">
        {sourceMeta(row, now)}
      </p>
      {problem ? (
        <div
          className={`flex items-center gap-2 rounded-tile py-1 pl-3 pr-1 ${PROBLEM_TONE[problem.status === "slow" ? "warn" : "down"]}`}
          data-testid="source-problem"
        >
          <span aria-hidden className="size-1.5 shrink-0 rounded-pill bg-current" />
          <p className="flex-1 py-1 text-footnote">{healthWords(problem, now)}</p>
          {onRetry && !keyProblem ? (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-chip shrink-0 rounded-pill px-3 text-callout font-regular text-fg-1 hover:bg-surface-3"
              aria-label={`Retry ${SOURCE_LABEL[row.source]}`}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {row.usedFor.length ? (
        <>
          <div className="hidden flex-wrap items-center gap-1 lg:flex" data-testid="source-chips">
            <span className="mr-1 text-footnote text-fg-3">Used here for</span>
            {row.usedFor.map((item) => (
              <span
                key={item}
                className="inline-flex h-6 items-center rounded-pill bg-surface-3 px-2 text-footnote text-fg-2"
              >
                {item}
              </span>
            ))}
          </div>
          <p className="text-footnote text-fg-2 lg:hidden" data-testid="source-sentence">
            <span className="text-fg-3">Used here for: </span>
            {usedForSentence(row.usedFor)}
          </p>
        </>
      ) : null}
    </li>
  );
}

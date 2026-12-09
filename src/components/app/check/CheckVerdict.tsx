/**
 * Check's verdict, "What we see": how many things stand out, their lines, then the checks that did not stand out,
 * folded (open from 1280 px in a window 900 px tall or more), the rule behind each, and the credit. Every word and
 * count comes from the engine (TokenInfo.verdict and its lines); a check that could not be read says Not available
 * and never stands out.
 *
 * The page renders it three times, one for each layout (under the token picker up to 1279 px; at the top of the
 * right column from 1280 px, open when the window is tall and folded when it is short), and CSS shows one: the fold
 * starts open or closed with no script.
 */
import { useId } from "react";
import { NOT_AVAILABLE, TOKEN_CHECK_COUNT, TOKEN_CHECK_RULES_TEXT, type TokenInfo } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { Icon } from "@/components/Icon";
import { formatUtc } from "@/lib/format";
import { LocalTime } from "../ui/LocalTime";

/** "Nothing stands out", "1 thing stands out", "3 things stand out". */
export function verdictHeadline(n: number): string {
  if (n === 0) return "Nothing stands out";
  return n === 1 ? "1 thing stands out" : `${n} things stand out`;
}

const CARD = "flex-col gap-3 rounded-card bg-surface-1";

export function CheckVerdict({
  info,
  wide,
  open = wide,
  className = "",
}: {
  info: TokenInfo;
  /** The desktop card: more padding. */
  wide: boolean;
  /** The other checks start open (the desktop card in a tall window). */
  open?: boolean;
  className?: string;
}) {
  const id = useId();
  const verdict = info.verdict;
  if (!verdict) return null;
  const calm = verdict.checks.filter((c) => !c.standsOut);
  const lines = info.reasons;
  const settingsAt = info.freshness.solana_rpc.fetchedAt ?? info.at;
  return (
    <section
      aria-labelledby={id}
      className={`flex ${CARD} ${wide ? "p-6" : "p-4"} ${className}`}
      data-testid="check-verdict"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-callout font-regular text-fg-2">
          What we see
        </h2>
        <span className="text-footnote text-fg-3">{TOKEN_CHECK_COUNT} checks</span>
      </div>
      <p className="text-headline text-fg-1" data-testid="verdict-headline">
        {verdictHeadline(verdict.standsOut)}
      </p>
      {lines.length ? (
        <ul data-testid="verdict-lines">
          {lines.map((r, i) => (
            <li key={`${r.code}-${i}`} className="flex min-h-11 items-start gap-3 py-3 text-callout text-fg-1">
              {/* On the first line's middle (20 px lines), so a line that wraps keeps its dot at the top. */}
              <span
                aria-hidden
                className={`mt-1.5 size-2 shrink-0 rounded-pill ${r.tone === "bad" ? "bg-down" : "bg-warn"}`}
              />
              {r.text}
            </li>
          ))}
        </ul>
      ) : null}
      <details open={open} className={`group ${lines.length ? "border-t border-hairline" : ""}`}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-callout text-fg-2 hover:text-fg-1 [&::-webkit-details-marker]:hidden">
          <span>
            {calm.length === TOKEN_CHECK_COUNT ? `See the ${calm.length} checks` : `The other ${calm.length} checks`}
          </span>
          <Icon name="down" size={16} className="shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <dl data-testid="verdict-checks">
          {calm.map((c) => (
            // 44 px with its hairline (1 + 11 + 20 + 12); a value that wraps keeps its dot on the first line.
            <div
              key={c.id}
              className="flex min-h-11 items-start gap-3 border-t border-hairline pt-2.75 pb-3 text-callout"
            >
              <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-pill bg-fg-3" />
              <dt className="flex-1 text-fg-2">{c.label}</dt>
              <dd className={`text-right tabular-nums ${c.value === null ? "text-fg-2" : "text-fg-1"}`}>
                {c.value ?? NOT_AVAILABLE}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-pretty pt-2 text-footnote text-fg-2">{TOKEN_CHECK_RULES_TEXT}</p>
      </details>
      <Attribution
        quotes={false}
        note={
          <>
            Token settings: Solana · as of <LocalTime iso={settingsAt} utc={formatUtc(settingsAt)} />
          </>
        }
      />
    </section>
  );
}

/**
 * The verdict while the token info loads: its heading, a headline and the rows to come, nothing that reads as a
 * result. Below 1280 px, two lines and the folded checks. From 1280 px, the usual case, one flagged line, then the
 * fold with its hairline: open in a tall window (six rows and the rule), folded in a short one. The card has the final
 * card's height, so the round trip under it does not move when the verdict arrives.
 */
export function CheckVerdictSkeleton({
  wide,
  open = wide,
  className = "",
}: {
  wide: boolean;
  open?: boolean;
  className?: string;
}) {
  const row = (key: number, border: boolean) => (
    <span key={key} className={`flex min-h-11 items-center gap-3 ${border ? "border-t border-hairline" : ""}`}>
      <span className="lt-skeleton block size-2 shrink-0 rounded-pill" />
      <span className="lt-skeleton block h-4 w-1/2 rounded-tile" />
    </span>
  );
  return (
    <div
      className={`flex ${CARD} ${wide ? "p-6" : "p-4"} ${className}`}
      aria-hidden="true"
      data-testid="check-verdict-loading"
    >
      <div className="flex items-baseline justify-between gap-3 text-callout text-fg-2">
        <span>What we see</span>
        <span className="text-footnote text-fg-3">{TOKEN_CHECK_COUNT} checks</span>
      </div>
      <span className="lt-skeleton block h-6 w-48 rounded-tile" />
      {wide ? (
        <>
          <div>{row(0, false)}</div>
          <div className="border-t border-hairline">
            <span className="flex min-h-11 items-center text-callout text-fg-2">
              See the {TOKEN_CHECK_COUNT} checks
            </span>
            {open ? (
              <>
                {Array.from({ length: TOKEN_CHECK_COUNT - 1 }, (_, i) => row(i, true))}
                <p className="text-pretty pt-2 text-footnote text-fg-2">{TOKEN_CHECK_RULES_TEXT}</p>
              </>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <div>{[0, 1].map((i) => row(i, false))}</div>
          <span className="flex min-h-11 items-center border-t border-hairline text-callout text-fg-2">
            See the {TOKEN_CHECK_COUNT} checks
          </span>
        </>
      )}
      {/* The credit's two 16 px lines. */}
      <div className="flex flex-col">
        {["w-40", "w-56"].map((w) => (
          <span key={w} className="flex h-4 items-center">
            <span className={`lt-skeleton block h-3 rounded-tile ${w}`} />
          </span>
        ))}
      </div>
    </div>
  );
}

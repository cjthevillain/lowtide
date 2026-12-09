/**
 * The wallet report while it loads. Each block is built like the block that replaces it, with the same paddings,
 * gaps and line heights, so the report lands without anything moving: the summary (hero words, the Vessel, the bar,
 * the two loss lines and the fee line), "Where the gap comes from" with four rows, "What we see" with three lines, and
 * the holdings (the table from 1024 px, the rows on phones). Logos and the Vessel are circles, as they load.
 *
 * The hero says in words what is happening (it is in the server's HTML, so the first paint already carries the page's
 * main text). Without JavaScript the report never loads: the hero's words give way to the landing's still line, in
 * the landing's look (centred, 15/22 px, text-2), the skeleton blocks go (they would never fill, and read as loading
 * for ever), and the credit shows under the line. All of that sits in <noscript>, so with JavaScript on nothing
 * changes.
 */
import { Attribution } from "@/components/Attribution";
import { NO_SCRIPT_LINE } from "@/components/landing/NoScript";
import { Skeleton } from "../ui/primitives";

const NO_SCRIPT_CSS = ".lt-js{display:none}";

/** One line of text, as tall as the type it stands for, with a bar of the given width in it. */
function Line({ h = "h-5", w, bar = "h-3" }: { h?: string; w: string; bar?: string }) {
  return (
    <span className={`flex items-center ${h}`}>
      <Skeleton className={`${bar} ${w} rounded-pill`} />
    </span>
  );
}

/** The summary: hero words, then the Vessel row (phones), the bar, the two loss lines and the fee line. */
function SummaryBlock({ example }: { example: boolean }) {
  return (
    <div className="flex flex-col lg:rounded-card lg:bg-surface-1 lg:p-6" data-skel="summary">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2 px-4 pb-8 pt-2 lg:p-0">
          <span className="text-callout text-fg-2">On screen</span>
          {/* The hero figure and the line under it: 60 + 8 + 20 px. The words are the first paint's largest text (its
              LCP), so they are title-sized; their third line runs into the padding below, never past the column. At
              320 px they would take four lines, so they are a headline there. */}
          <div className="h-[88px]">
            <p
              className="lt-js max-w-md text-headline text-fg-2 min-[360px]:text-title"
              role="status"
              data-testid="report-loading-words"
            >
              Getting prices and live sell quotes for each token in this wallet
            </p>
            <noscript>
              <style>{NO_SCRIPT_CSS}</style>
              <p
                className="py-4 text-center text-[15px] leading-[22px] font-normal text-fg-2 [text-wrap:balance]"
                data-testid="report-noscript"
              >
                {NO_SCRIPT_LINE}
              </p>
            </noscript>
          </div>
          {/* The Example label: two lines on phones, one from 1024 px. */}
          {example ? <span className="lt-js mt-2 h-8 lg:h-6" aria-hidden /> : null}
        </div>
        <div className="lt-js hidden shrink-0 flex-col items-center lg:flex" aria-hidden>
          <Skeleton className="size-24 rounded-pill" />
          <Line h="h-4" w="w-12" bar="h-2.5" />
        </div>
      </div>
      <div
        className="lt-js flex flex-col gap-4 rounded-card bg-surface-1 p-4 lg:flex-1 lg:rounded-none lg:bg-transparent lg:p-0 lg:pt-8"
        data-testid="skeleton-card"
      >
        <div className="flex items-center gap-3 lg:hidden">
          <Skeleton className="size-16 shrink-0 rounded-pill" />
          <div className="flex flex-1 flex-col">
            <Line h="h-6" w="w-28" />
            <Line w="w-36" />
          </div>
        </div>
        <Skeleton className="h-2 w-full rounded-pill" />
        <div className="flex flex-col gap-3">
          <Line w="w-full" />
          <Line w="w-full" />
        </div>
        {/* The fee line (the examples have no network fee to show). */}
        {example ? null : (
          <span className="lg:mt-auto">
            <Line h="h-4" w="w-56" bar="h-2.5" />
          </span>
        )}
      </div>
    </div>
  );
}

/** "Where the gap comes from": its head and four rows (60 px on desktop; on phones a row and its bar). */
function GapBlock() {
  return (
    <div
      className="lt-js flex min-w-0 flex-col gap-1 rounded-card bg-surface-1 p-4 lg:gap-0 lg:p-6"
      data-skel="gap"
      data-testid="skeleton-card"
    >
      <div className="flex flex-col gap-1 lg:min-h-12">
        <Line h="h-6" w="w-48" />
        <Line h="h-4" w="w-40" bar="h-2.5" />
      </div>
      <ul className="flex flex-col lg:pt-3">
        {[0, 1, 2, 3].map((i) => (
          <li
            key={i}
            className={`flex flex-col gap-2 py-3 lg:h-[60px] lg:flex-row lg:items-center lg:gap-3 lg:py-0 ${i ? "border-t border-hairline" : ""}`}
          >
            <span className="flex min-h-9 items-center gap-3 lg:contents">
              <Skeleton className="size-7 shrink-0 rounded-pill" />
              <span className="flex min-w-0 flex-1 flex-col lg:w-[200px] lg:flex-none">
                <Line w="w-24" />
                <Line h="h-4" w="w-32" bar="h-2.5" />
              </span>
              <span className="hidden min-w-0 flex-1 lg:block">
                <Skeleton className="h-1.5 w-full rounded-pill" />
              </span>
              <Line w="w-16" />
            </span>
            <Skeleton className="h-1 w-full rounded-pill lg:hidden" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "What we see": the title and three lines (three columns from 1280 px). */
function SeeBlock() {
  const cell = (i: number) => (
    <li
      key={i}
      className={`flex items-start gap-3 py-3.5 lg:py-4 xl:flex-1 xl:px-6 xl:pb-0 xl:pt-5 ${i ? "border-t border-hairline xl:border-l xl:border-t-0" : ""}`}
    >
      <Skeleton className="mt-1.5 size-2 shrink-0 rounded-pill" />
      {/* Two lines on phones; one, two and one in the stacked rows of the 600 px column and from 1024 to 1279 px;
          then three columns of four lines, three from 1440 px, as the example's sentences wrap. */}
      <span className="flex flex-1 flex-col">
        <Line w="w-full" />
        <span className={i === 1 ? "contents" : "contents sm:hidden xl:contents"}>
          <Line w="w-2/3" />
        </span>
        <span className="hidden xl:contents">
          <Line w="w-full" />
        </span>
        <span className="hidden xl:max-[1439.98px]:contents">
          <Line w="w-1/2" />
        </span>
      </span>
    </li>
  );
  return (
    <div
      className="lt-js flex flex-col rounded-card bg-surface-1 px-4 pb-2 pt-4 lg:gap-2 lg:px-0 lg:pb-0 lg:pt-6 xl:pb-6"
      data-skel="see"
      data-testid="skeleton-card"
    >
      <span className="lg:px-6">
        <Line h="h-6" w="w-28" />
      </span>
      <ul className="flex flex-col lg:px-6 xl:flex-row xl:px-0">{[0, 1, 2].map(cell)}</ul>
    </div>
  );
}

/** The holdings: the table's head and rows from 1024 px; the title, the count pills and the rows on phones. */
function HoldingsBlock() {
  return (
    <div className="lt-js flex flex-col gap-2" data-skel="holdings" data-testid="skeleton-card">
      <div className="flex flex-col gap-2 px-4 pt-2 lg:hidden">
        <span className="flex min-h-chip items-center">
          <Skeleton className="h-4 w-24 rounded-pill" />
        </span>
        <Skeleton className="h-[26px] w-48 rounded-pill" />
      </div>
      <div className="rounded-card bg-surface-1 px-4 lg:px-6 lg:pb-2 lg:pt-2">
        <span className="hidden min-h-control items-center lg:flex">
          <Skeleton className="h-4 w-24 rounded-pill" />
        </span>
        <span className="hidden h-10 border-b border-hairline lg:block" />
        {[0, 1, 2].map((i) => (
          <div key={i} className={`flex h-row items-center gap-3 lg:h-16 ${i ? "border-t border-hairline" : ""}`}>
            <Skeleton className="size-10 shrink-0 rounded-pill lg:size-8" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-3.5 w-28 rounded-pill" />
              <Skeleton className="h-3 w-20 rounded-pill" />
            </div>
            <Skeleton className="h-6 w-24 rounded-pill" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** `holdings`: the All holdings page, which shows the holdings only. `example`: room for the Example label. */
export function ReportSkeleton({ example = false, holdings = false }: { example?: boolean; holdings?: boolean }) {
  if (holdings)
    return (
      <div className="flex flex-col gap-6" aria-busy="true" data-testid="report-loading">
        <HoldingsBlock />
      </div>
    );
  return (
    <div className="flex flex-col gap-6" aria-busy="true" data-testid="report-loading">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[520px_minmax(0,1fr)] xl:items-stretch">
        <SummaryBlock example={example} />
        <GapBlock />
      </div>
      <SeeBlock />
      <HoldingsBlock />
      <noscript>
        <footer className="flex flex-col px-6 lg:items-center lg:text-center">
          <Attribution className="lg:text-center" />
        </footer>
      </noscript>
    </div>
  );
}

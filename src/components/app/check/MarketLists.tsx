/**
 * Check's starting lists: CoinGecko's trending and newest pools on Solana (rows in MarketRow.tsx), and the card foot
 * the wallet's own list shares. A tap on a row runs Check for that token at $100; no quote is asked for before.
 */
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { COINGECKO_API_URL, type MarketList, type MarketLists as Lists } from "@/contracts/client";
import { LocalTime } from "../ui/LocalTime";
import type { ResourceState } from "../data/store";
import { Thumb } from "../ui/Thumb";
import { MarketRow, SkeletonRows, Unavailable } from "./MarketRow";
import { useCheckedStatus } from "./recent";

type OnCheck = (mint: string, usd: number) => void;

/** The card foot: a hairline, then "Listed by CoinGecko · 19:36 UTC". */
export function Foot({ children }: { children: ReactNode }) {
  return <p className="mt-1 border-t border-hairline px-3 pt-3 text-[12px] leading-4 text-fg-3">{children}</p>;
}

const CgLink = () => (
  <a
    href={COINGECKO_API_URL}
    target="_blank"
    rel="noopener noreferrer"
    className="underline underline-offset-2 hover:text-fg-1"
  >
    CoinGecko
  </a>
);

function listFoot(kind: "trending" | "new", list: MarketList | null): ReactNode {
  const time = list ? (
    <>
      {" · "}
      <LocalTime iso={list.at} />
    </>
  ) : null;
  return kind === "trending" ? (
    <>
      Listed by <CgLink />
      {time}
    </>
  ) : (
    <>
      Newest first, listed by <CgLink />
      {time}
    </>
  );
}

const TITLE = { trending: "Trading now on Solana", new: "New pools on Solana" } as const;

/** One market list's body: its rows, six skeleton rows while loading, or "Not available right now". */
function MarketBody({
  kind,
  lists,
  onCheck,
}: {
  kind: "trending" | "new";
  lists: ResourceState<Lists>;
  onCheck: OnCheck;
}) {
  const data = lists.data?.[kind];
  if (!lists.data) {
    if (lists.status === "error") return <Unavailable />;
    return (
      <>
        <p className="sr-only" role="status">
          Getting {TITLE[kind]}
        </p>
        <SkeletonRows />
      </>
    );
  }
  if (!data || !("rows" in data) || !data.rows.length) return <Unavailable />;
  return <MarketRows list={data} kind={kind} onCheck={onCheck} />;
}

function MarketRows({ list, kind, onCheck }: { list: MarketList; kind: "trending" | "new"; onCheck: OnCheck }) {
  const statusOf = useCheckedStatus();
  return (
    <ul className="flex flex-col" data-testid={`market-${kind}`}>
      {list.rows.map((r, i) => (
        <li key={r.token.mint} className="relative">
          {i ? <span aria-hidden className="absolute inset-x-3 top-0 h-px bg-hairline md:hidden" /> : null}
          <MarketRow row={r} at={list.at} status={statusOf(r.token.mint)} onCheck={onCheck} />
        </li>
      ))}
    </ul>
  );
}

const listOf = (lists: ResourceState<Lists>, kind: "trending" | "new"): MarketList | null => {
  const l = lists.data?.[kind];
  return l && "rows" in l ? l : null;
};

/**
 * One market list. On phones: its title over a rounded list with hairlines and the credit under it, shown when its tab
 * is on. From 768 px: a card of its own, beside the other list.
 */
function MarketPanel({
  kind,
  on,
  tabId,
  lists,
  onCheck,
}: {
  kind: "trending" | "new";
  on: boolean;
  tabId: string;
  lists: ResourceState<Lists>;
  onCheck: OnCheck;
}) {
  const id = useId();
  return (
    <section
      id={`${tabId}-panel`}
      role="tabpanel"
      aria-labelledby={id}
      className={`${on ? "flex" : "hidden"} min-w-0 flex-col gap-2 md:flex md:gap-1 md:rounded-card md:bg-surface-1 md:px-3 md:pb-3 md:pt-5`}
      data-testid={`market-card-${kind}`}
    >
      <div className="flex items-center justify-between gap-3 px-1.5 text-footnote text-fg-2 md:items-baseline md:px-3 md:pb-1">
        <h2 id={id} className="md:text-body md:font-regular md:text-fg-1">
          {TITLE[kind]}
        </h2>
        <p>24h volume</p>
      </div>
      <div className="rounded-card bg-surface-1 p-1 md:flex-1 md:rounded-none md:bg-transparent md:p-0">
        <MarketBody kind={kind} lists={lists} onCheck={onCheck} />
      </div>
      <p className="pt-2 text-center text-[12px] leading-4 text-fg-3 md:mt-1 md:border-t md:border-hairline md:px-3 md:pt-3 md:text-left">
        {listFoot(kind, listOf(lists, kind))}
      </p>
    </section>
  );
}

const OPTIONS: ["trending" | "new", string][] = [
  ["trending", "Trading now"],
  ["new", "New pools"],
];

/**
 * The two market lists, laid out by CSS so the server's page is already the right one: on phones a Trading now | New
 * pools switch shows one list at a time; from 768 px both lists sit side by side, and from 1280 px `first` (the wallet
 * card) joins them as a third column.
 */
export function MarketLists({
  lists,
  onCheck,
  first,
}: {
  lists: ResourceState<Lists>;
  onCheck: OnCheck;
  first?: ReactNode;
}) {
  const [kind, setKind] = useState<"trending" | "new">("trending");
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const go = (i: number) => {
    const j = (i + OPTIONS.length) % OPTIONS.length;
    setKind(OPTIONS[j]![0]);
    refs.current[j]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key === "ArrowRight") go(i + 1);
    else if (e.key === "ArrowLeft") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(OPTIONS.length - 1);
    else return;
    e.preventDefault();
  };
  return (
    <div className={`flex flex-col gap-3 md:grid md:grid-cols-2 md:gap-6 ${first ? "xl:grid-cols-3" : ""}`}>
      {first}
      <div
        role="tablist"
        aria-label="Which list"
        className="relative flex gap-1 rounded-pill bg-surface-1 p-1 md:hidden"
        data-testid="market-switch"
      >
        <Thumb at={kind} className="inset-y-1 rounded-pill bg-surface-3" />
        {OPTIONS.map(([k, label], i) => {
          const on = k === kind;
          return (
            <button
              key={k}
              ref={(el) => {
                refs.current[i] = el;
              }}
              id={`${id}-${k}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`${id}-${k}-panel`}
              tabIndex={on ? 0 : -1}
              onClick={() => setKind(k)}
              onKeyDown={(e) => onKey(e, i)}
              // 40 tall in a 48 track: the hit area takes in 2 px above and below, so a finger gets 44.
              className={`relative z-[1] h-10 flex-1 rounded-pill text-callout transition-colors after:absolute after:inset-x-0 after:-inset-y-0.5 ${on ? "font-semibold text-fg-1" : "text-fg-2 hover:text-fg-1"}`}
            >
              {label}
            </button>
          );
        })}
      </div>
      {OPTIONS.map(([k]) => (
        <MarketPanel key={k} kind={k} on={k === kind} tabId={`${id}-${k}`} lists={lists} onCheck={onCheck} />
      ))}
    </div>
  );
}

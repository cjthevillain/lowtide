/**
 * Check before you buy, as state: which step the URL is on, the token and round trip it loads, the amount in the
 * field and the token picker. The page only lays these out (routes/_app/check.tsx).
 *
 * Steps live in the URL: no token yet, ?mint=&step=amount (token info and the amount), ?mint=&usd= (the result). A
 * token with no amount in the link (a list, the field, the picker, a link, a token address opened as a wallet) is
 * quoted at START_USD at once (the route's validateSearch); "Change the amount" opens the amount step. The amount
 * field follows the URL's amount on every history entry (Back and Forward included) until it is edited there.
 */
import { useEffect, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { isSolanaAddress, type MarketLists, type RoundTripCheck, type TokenInfo } from "@/contracts/client";
import { usePublishSourceHealth } from "@/components/SourceHealthBanner";
import { api, keys } from "../data/api";
import { clearMintRedirect, mintRedirectedTo } from "../data/mint-redirect";
import { useSession } from "../data/session";
import { load, peek, useResource } from "../data/store";
import { useWalletResource } from "../data/wallet";
import { START_USD } from "./MarketRow";
import { rememberCheck } from "./recent";
import { choiceFromInfo, tokenChoices, type TokenChoice } from "./token-choice";

const NO_SOURCES: never[] = [];
const FIRST_AMOUNT = String(START_USD);

/** `mint` as in the link (a token address, or text that is not one), and the amount once one is reviewed. */
export function useCheckFlow({ mint: asked, usd }: { mint?: string; usd?: number }) {
  // A link whose mint is not a Solana address: the starting screen, with the error under the field.
  const mint = asked && isSolanaAddress(asked) ? asked : undefined;
  const badMint = asked && !mint ? asked : null;
  const navigate = useNavigate({ from: "/check" });
  const inView = useSession((s) => s.walletInView);
  // Tokens to pick from: the wallet opened in this tab, if its report is already here (no extra request).
  const wallet = useWalletResource(inView, false);
  const choices = tokenChoices(wallet.data);
  const result = useResource<RoundTripCheck>(mint && usd ? keys.check(mint, usd) : null, (s) =>
    api.check(mint!, usd!, s),
  );
  // What the token is, before any quote (cached by the server for a minute; free to ask again).
  const info = useResource<TokenInfo>(mint ? keys.tokenInfo(mint) : null, (s) => api.tokenInfo(mint!, s));
  const infoData = info.data && info.data.token.mint === mint ? info.data : null;

  // The field's text belongs to one history entry; a new entry (a review, Back, Forward) starts from its own amount.
  const entry = useRouterState({ select: (s) => s.location.state.__TSR_key ?? s.location.href });
  const [edit, setEdit] = useState<{ entry: string; text: string }>(() => ({
    entry,
    text: usd ? String(usd) : FIRST_AMOUNT,
  }));
  const amount = edit.entry === entry || usd === undefined ? edit.text : String(usd);
  const setAmount = (text: string) => setEdit({ entry, text });
  /** Carry this text to the entry we are about to open (its own amount wins when it has one). */
  const carryAmount = (text: string) => setEdit({ entry: "", text });

  const [pickerAsked, setPicker] = useState(false);
  // A pasted address stays where it was pasted ("Checking…") until its token info is here (or has failed, which the
  // page then explains); a token picked from a list, or one already looked up in this tab, moves on at once.
  const [asking, setChecking] = useState<string | null>(null);
  // Once the asked token's info is in this tab (or failed to load), it is checked for good.
  const settled =
    asking !== null &&
    (peek<TokenInfo>(keys.tokenInfo(asking)) !== null ||
      (asking === mint && (infoData !== null || info.status === "error")));
  const checking = settled ? null : asking;
  // The check is back: the picker that asked for it closes.
  const picker = pickerAsked && !settled;
  // The starting screen: no token yet, or a token pasted on it that is still being looked up.
  const start = !mint || (checking === mint && !picker);
  const lists = useResource<MarketLists>(start ? keys.marketLists() : null, (s) => api.marketLists(s));
  const retry = result.data ? result.reload : mint ? info.reload : lists.reload;
  usePublishSourceHealth(
    result.data?.sourceHealth ??
      info.data?.sourceHealth ??
      (start ? lists.data?.sourceHealth : undefined) ??
      NO_SOURCES,
    retry,
  );

  // A token address opened as a wallet was sent here: say so on this visit, until the next check or navigation.
  const [redirected, setRedirected] = useState(() => mintRedirectedTo());
  useEffect(() => clearMintRedirect(), []);
  const redirectNote = redirected !== null && redirected === mint && !start;

  const check = result.data;
  // "Recently checked": each result that comes back is kept on this device (the last three).
  useEffect(() => {
    if (check && mint && usd && check.token.mint === mint && check.selectedUsd === usd) rememberCheck(check);
  }, [check, mint, usd]);

  const held = mint ? choices.find((c) => c.mint === mint) : undefined;
  const choice: TokenChoice | null = mint
    ? infoData
      ? { ...choiceFromInfo(infoData), ...(held ? { priceUsd: held.priceUsd ?? infoData.price.usd.value } : {}) }
      : (held ?? { mint, token: check && check.token.mint === mint ? check.token : null, priceUsd: null })
    : null;

  // Always fresh quotes for a review, a list tap or a recent check opened again. A review of the same token keeps the
  // page where it is (the answer updates in place); another token starts at the top.
  const runCheck = (m: string, value: number, keepScroll = false) => {
    load(keys.check(m, value), (s) => api.check(m, value, s), true);
    carryAmount(String(value));
    setChecking(null);
    setPicker(false);
    setRedirected(null);
    void navigate({ search: { mint: m, usd: value }, resetScroll: !keepScroll });
  };
  const review = () => {
    const n = Number(amount);
    if (!mint || !(n > 0)) return;
    runCheck(mint, Math.round(n * 100) / 100, true);
  };
  const pick = (m: string, via: "field" | "list") => {
    setRedirected(null);
    void navigate({ search: { mint: m } });
    if (via === "field" && !peek<TokenInfo>(keys.tokenInfo(m))) {
      setChecking(m);
      return;
    }
    setChecking(null);
    setPicker(false);
  };
  const openPicker = () => {
    setChecking(null);
    setPicker(true);
  };
  const closePicker = () => {
    setChecking(null);
    setPicker(false);
  };
  // What is already here about a token, with no new call: the wallet in view's row, or token info from this tab.
  const atHand = (m: string): TokenChoice | null => {
    const own = choices.find((c) => c.mint === m);
    if (own) return own;
    const cached = peek<TokenInfo>(keys.tokenInfo(m));
    return cached ? choiceFromInfo(cached) : null;
  };

  return {
    mint,
    usd,
    badMint,
    wallet,
    choices,
    result,
    check,
    info,
    infoData,
    lists,
    retry,
    start,
    choice,
    // A pasted token gets the amount step once we know what it is; a token from the wallet in view straight away.
    known: Boolean(held || infoData),
    amount,
    setAmount,
    picker,
    openPicker,
    closePicker,
    checking,
    redirectNote,
    runCheck,
    review,
    pick,
    atHand,
    /** Back from the result to the amount step (phones), with the result's amount in the field. */
    toAmount: () => {
      carryAmount(amount);
      void navigate({ search: { mint, step: "amount" } });
    },
  };
}

/**
 * Rule edits on a live watch: shown at once, saved once they settle (a time field sends a value per keystroke).
 *
 * An edit belongs to the watch it was made on. Switching to another watch, or leaving the page, sends the waiting edit
 * to its own watch straight away, so it is never dropped and never saved onto the next watch.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { WatchRules } from "@/contracts/client";
import type { Loaded } from "../data/api";
import { watchApi, type WatchState } from "./watch-api";

/** How long rule edits settle before they are saved. */
export const SAVE_AFTER_MS = 700;

export type RuleEdit = { id: string; rules: WatchRules };

/**
 * `onSaved` hears every answer except one overtaken by a newer edit of the same watch (that edit's answer follows).
 * It may run after the page has gone, so it should only update shared state there.
 */
export function useRuleEdits(onSaved: (edit: RuleEdit, r: Loaded<WatchState>) => void) {
  const [edit, setEdit] = useState<RuleEdit | null>(null);
  const [inFlight, setInFlight] = useState(0);
  const queued = useRef<RuleEdit | null>(null);
  const newest = useRef<RuleEdit | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const answer = useRef(onSaved);
  useEffect(() => {
    answer.current = onSaved;
  });

  /** Send the waiting edit now, if there is one. */
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const e = queued.current;
    queued.current = null;
    if (!e) return;
    setInFlight((n) => n + 1);
    void watchApi.update(e.id, { rules: e.rules }).then((r) => {
      setInFlight((n) => n - 1);
      setEdit((cur) => (cur === e ? null : cur));
      const overtaken = newest.current !== e && newest.current?.id === e.id;
      if (!overtaken) answer.current(e, r);
    });
  }, []);

  /** A new set of rules for watch `id`: shown at once, sent once edits settle. */
  const change = useCallback(
    (id: string, rules: WatchRules) => {
      if (queued.current && queued.current.id !== id) flush();
      const e = { id, rules };
      queued.current = e;
      newest.current = e;
      setEdit(e);
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_AFTER_MS);
    },
    [flush],
  );

  /** Forget the waiting edit (its watch is deleted or gone). */
  const discard = useCallback(() => {
    clearTimeout(timer.current);
    queued.current = null;
    newest.current = null;
    setEdit(null);
  }, []);

  // Leaving the page sends what is waiting.
  useEffect(() => flush, [flush]);

  /** The rules to show for a watch: its unsaved edit, else what the server has. */
  const rulesFor = (w: WatchState) => (edit?.id === w.watchId ? edit.rules : w.subscription.rules);

  return { rulesFor, saving: inFlight > 0, change, flush, discard };
}

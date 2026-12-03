/**
 * The history strip’s words and spark. BOARD is the example basket’s three checks as board C1 draws them
 * (3 Dec 2026, 19:35, 20:03 and 20:28 UTC; the 19:35 values read back from its change lines); the other histories are
 * TEST DATA (made-up values and times).
 */
import { describe, expect, it } from 'vitest';
import { SPARK_MAX_CHECKS, changeSince, sparkCaption, sparkOf, stripSub } from './history';
import type { HistoryPoint } from './session';

const pt = (at: string, onScreenUsd: number, ifSoldNowUsd: number, i = 0): HistoryPoint => ({ snapshotId: `snap_test_${i}`, at, onScreenUsd, ifSoldNowUsd });
/** Board C1: the example basket at 19:35, 20:03 and 20:28 UTC. */
const BOARD = [pt('2026-12-03T19:35:00Z', 2646, 2125, 1), pt('2026-12-03T20:03:00Z', 2683, 2169, 2), pt('2026-12-03T20:28:00Z', 2554, 2054, 3)];

describe('history strip (two or more checks)', () => {
  it('the subtitle: Today, or Since {d Mon} when the checks span midnight UTC', () => {
    expect(stripSub(BOARD)).toBe('Today · 3 checks');
    expect(stripSub(BOARD.slice(0, 2))).toBe('Today · 2 checks');
    const late = [pt('2026-12-02T23:50:00Z', 100, 90), pt('2026-12-03T00:10:00Z', 100, 91)];
    expect(stripSub(late)).toBe('Since 2 Dec · 2 checks');
  });

  it('the change lines against the first check, as on the board; under $1 is No change', () => {
    const first = BOARD[0]!;
    const last = BOARD[2]!;
    expect(changeSince(last.onScreenUsd, first.onScreenUsd, first.at)).toEqual({ text: '−$92 since 19:35', tone: 'down' });
    expect(changeSince(last.ifSoldNowUsd, first.ifSoldNowUsd, first.at)).toEqual({ text: '−$71 since 19:35', tone: 'down' });
    expect(changeSince(2700.4, 2646, first.at)).toEqual({ text: '+$54 since 19:35', tone: 'up' });
    expect(changeSince(2646.6, 2646, first.at)).toEqual({ text: 'No change since 19:35', tone: 'none' });
    expect(changeSince(2645.2, 2646, first.at)).toEqual({ text: 'No change since 19:35', tone: 'none' });
  });

  it('the spark: x by time, one y scale for both lines, the band between them, inside the padding', () => {
    const s = sparkOf(BOARD, 200, 40);
    expect(s.onScreen.map(([x]) => x)).toEqual([4, 4 + Math.round(((28 / 53) * 192) * 10) / 10, 196]);
    const ys = [...s.onScreen, ...s.ifSoldNow].map(([, y]) => y);
    expect(Math.min(...ys)).toBe(4); // the highest value of both lines at the top
    expect(Math.max(...ys)).toBe(36); // the lowest at the bottom
    for (let i = 0; i < BOARD.length; i++) expect(s.onScreen[i]![1]).toBeLessThan(s.ifSoldNow[i]![1]);
    expect(s.band.startsWith('M4 ')).toBe(true);
    expect(s.band.endsWith(' Z')).toBe(true);
    expect(sparkCaption(BOARD)).toBe('19:35 → 20:28 UTC');
  });

  it('20 checks at most on the spark (the latest), all of them in the count', () => {
    const many = Array.from({ length: 27 }, (_, i) => pt(new Date(Date.parse('2026-12-03T10:00:00Z') + i * 600_000).toISOString(), 1000 + i, 900 + i, i));
    const shown = many.slice(-SPARK_MAX_CHECKS);
    expect(shown).toHaveLength(20);
    expect(stripSub(many)).toBe('Today · 27 checks');
    expect(sparkCaption(shown)).toBe('11:10 → 14:20 UTC');
    expect(sparkOf(shown, 160, 40).onScreen).toHaveLength(20);
  });

  it('a flat history sits in the middle; checks at the same time are spread evenly', () => {
    const flat = [pt('2026-12-03T10:00:00Z', 500, 500), pt('2026-12-03T10:00:00Z', 500, 500)];
    const s = sparkOf(flat, 100, 40);
    expect(s.onScreen).toEqual([
      [4, 20],
      [96, 20],
    ]);
  });
});

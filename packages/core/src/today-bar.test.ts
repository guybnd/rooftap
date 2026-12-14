import { describe, expect, it } from "vitest";
import { pickNowQueue, todayProgress } from "./feed";
import type { HeroItem } from "./hero";
import { POP_TODAY_BAR, nextUpAfter, todayBarMarkBox, todayBarMarkPlace, todayBarRankSegs, todayBarScrubAt, todayBarSnap, todayBarNextLabel, todayBarPickHoldMs, todayBarPlace, todayBarSegments } from "./today-bar";

const TODAY = "2026-10-18";

function item(overrides: Partial<HeroItem> = {}): HeroItem {
  return {
    id: overrides.id ?? "i1",
    type: "task",
    ownerSection: "household",
    title: "Bins",
    dueDate: TODAY,
    dueTime: null,
    overdue: false,
    done: false,
    assignedTo: null,
    sourceLabel: "Task",
    ...overrides,
  };
}

describe("todayBarSegments", () => {
  it("puts done first, then the Now queue in its order, then open items the card does not show", () => {
    const items = [
      item({ id: "today-a" }),
      item({ id: "old", dueDate: "2026-10-01", overdue: true }),
      item({ id: "done-1", done: true }),
      item({ id: "undated", dueDate: null }),
      item({ id: "soon", dueTime: "09:30" }),
    ];
    const queue = pickNowQueue(items, TODAY).map((i) => i.id);
    expect(todayBarSegments(items, queue)).toEqual([
      { id: "done-1", state: "done" },
      { id: "soon", state: "today" },
      { id: "old", state: "late" },
      { id: "today-a", state: "today" },
      { id: "undated", state: "today" },
    ]);
  });

  it("has one segment per item the count counts, and none for a queue id that is not today", () => {
    const items = [item({ id: "a" }), item({ id: "b", done: true })];
    expect(todayBarSegments(items, ["gone", "a"])).toHaveLength(2);
  });

  it("counts done the same as the count (todayProgress)", () => {
    const items = [item({ id: "a" }), item({ id: "b", done: true }), item({ id: "c", overdue: true })];
    const segs = todayBarSegments(items, []);
    expect(segs.filter((x) => x.state === "done")).toHaveLength(todayProgress(items).done);
  });
});

describe("todayBarPlace", () => {
  it("says where the card is, or that nothing is due", () => {
    expect(todayBarPlace(0, 8)).toBe("1 of 8 left");
    expect(todayBarPlace(2, 3)).toBe("3 of 3 left");
    expect(todayBarPlace(0, 0)).toBe("Nothing due today");
  });
  it('next up is the soonest open item after today, whatever the store order', () => {
    const it2 = (id: string, dueDate: string, dueTime?: string, done = false) => ({ id, dueDate, dueTime, done }) as unknown as HeroItem;
    const items = [it2('far', '2026-12-31'), it2('done', '2026-12-12', '08:00', true), it2('late', '2026-12-12', '15:00'), it2('soon', '2026-12-12', '09:00'), it2('today', '2026-12-11')];
    expect(nextUpAfter(items, '2026-12-11')?.id).toBe('soon');
    expect(nextUpAfter([], '2026-12-11')).toBeNull();
  });
  it('the place text on a day with nothing left', () => {
    expect(todayBarPlace(0, 0, 3)).toBe('All done today');
    expect(todayBarPlace(0, 0)).toBe('Nothing due today');
  });
});

describe("todayBarPickHoldMs (HOUP-913)", () => {
  it("keeps a tapped mark until a long move along the bar has landed", () => {
    // 1st to 12th: 11 steps of up to 300 ms each outlast the old fixed 2.5 s.
    expect(todayBarPickHoldMs(0, 11)).toBeGreaterThan(11 * 300);
    expect(todayBarPickHoldMs(5, 4)).toBeGreaterThanOrEqual(POP_TODAY_BAR.keyShowMs);
    expect(todayBarPickHoldMs(0, 11)).toBe(todayBarPickHoldMs(11, 0));
  });
});

describe("todayBarMarkBox (HOUP-916)", () => {
  it("centres on its segment's fill and reaches 3 px past the divider lines, as the mock's mark", () => {
    // The web demo at 412 wide: a 372 bar, 9 segments of 41.11 (39.11 fill + a 2 line), fills from 2, 43.11, ... (rounded lines there).
    const share = (372 - 5 - 2.5 * 8) / 9;
    const first = todayBarMarkBox(372, 9, 0);
    expect(first.width).toBeCloseTo(share + 2.5 + 6);
    expect(first.left + first.width / 2).toBeCloseTo(2.5 + share / 2);
    const last = todayBarMarkBox(372, 9, 8);
    expect(last.left + last.width / 2).toBeCloseTo(372 - 2.5 - share / 2);
    // Halfway through a slide it is halfway between two fills.
    expect(todayBarMarkBox(372, 9, 3.5).left).toBeCloseTo((todayBarMarkBox(372, 9, 3).left + todayBarMarkBox(372, 9, 4).left) / 2);
  });
  it("puts the pointer tip on the card: the bar's gap under it", () => {
    const M = POP_TODAY_BAR.mark;
    expect(M.rise - M.pointer.overlap + M.pointer.h).toBe(POP_TODAY_BAR.cardGap);
  });
});

describe("todayBarNextLabel (HOUP-917)", () => {
  it("says Back to first on the last card, as the pick page's E1", () => {
    expect(todayBarNextLabel(7, 8)).toBe("Back to first");
    expect(todayBarNextLabel(6, 8)).toBe("Next card");
    expect(todayBarNextLabel(0, 1)).toBe("Next card");
  });
});

describe('todayBarMarkPlace (HOUP-932)', () => {
  const segs = [4, 1, 2, 3, 1];
  it('sits on the top card at rest', () => {
    expect(todayBarMarkPlace(10, 9, segs)).toBe(1);
  });
  it('moves with the stack between two cards', () => {
    expect(todayBarMarkPlace(10.25, 9, segs)).toBeCloseTo(1.25);
    expect(todayBarMarkPlace(9.5, 9, segs)).toBeCloseTo(2.5);
  });
  it('runs back along the bar on the wrap', () => {
    expect(todayBarMarkPlace(12.5, 9, segs)).toBeCloseTo(2);
  });
  it('keeps to the card the bar shows', () => {
    expect(todayBarMarkPlace(10.5, 9, [-1, 1, -1])).toBe(1);
    expect(todayBarMarkPlace(10.5, 9, [-1, -1, -1])).toBe(-1);
    expect(todayBarMarkPlace(20, 9, segs)).toBe(-1);
    expect(todayBarMarkPlace(10, 9, [2, -1, 3])).toBe(-1);
  });
});

describe('todayBarRankSegs (HOUP-932)', () => {
  const seg = (id: string, state: 'done' | 'today' = 'today') => ({ id, state });
  it('finds each card on the bar', () => {
    expect(todayBarRankSegs(['c', 'a', 'b', null], [seg('a'), seg('b'), seg('c')], null)).toEqual({ segs: [2, 0, 1, -1], held: null });
  });
  it('keeps a leaving card where it was when its done write moves it', () => {
    const before = [seg('x', 'done'), seg('a'), seg('b'), seg('c')];
    const first = todayBarRankSegs([null, 'b', 'a', 'c'], before, null);
    expect(first.segs).toEqual([-1, 2, 1, 3]);
    const after = [seg('x', 'done'), seg('b', 'done'), seg('a'), seg('c')];
    expect(todayBarRankSegs([null, 'b', 'a', 'c'], after, first.held).segs).toEqual([-1, 2, 2, 3]);
  });
});

describe('dragging along the bar (HOUP-933)', () => {
  it('finds the segment under the finger, the inverse of the mark box', () => {
    for (const place of [0, 1, 2.5, 7]) {
      const b = todayBarMarkBox(372, 8, place);
      expect(todayBarScrubAt(b.left + b.width / 2, 372, 8)).toBeCloseTo(place);
    }
  });
  it('keeps the finger on the bar', () => {
    expect(todayBarScrubAt(-40, 372, 8)).toBe(0);
    expect(todayBarScrubAt(900, 372, 8)).toBe(7);
  });
  it('lets go on the nearest card it can show', () => {
    const open = [false, false, true, true, false, true];
    expect(todayBarSnap(0.2, open)).toBe(2);
    expect(todayBarSnap(4.4, open)).toBe(5);
    expect(todayBarSnap(3.4, open)).toBe(3);
    expect(todayBarSnap(1, [false, false])).toBe(-1);
  });
});


import { describe, expect, it } from "vitest";
import { pickNowQueue, todayProgress } from "./feed";
import type { HeroItem } from "./hero";
import { POP_TODAY_BAR, nextUpAfter, todayBarPickHoldMs, todayBarPlace, todayBarSegments } from "./today-bar";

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

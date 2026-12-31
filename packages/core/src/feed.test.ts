import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  compareHeroItems,
  nowStackRankIds,
  NOW_QUEUE_MAX,
  earnedAllClear,
  feedDayLabel,
  feedLandingAfter,
  feedRowFill,
  feedRowTone,
  feedRowWhen,
  groupFeedItems,
  heroItemEndsAt,
  heroItemEnded,
  heroItemEventDetails,
  heroItemOpenTarget,
  heroItemSectionId,
  meterSegments,
  nowQueueIndex,
  nowStackSteps,
  pickNowItem,
  pickNowQueue,
  todayProgress,
  weekBoardColumns,
} from "./feed";
import { POP_LOOKS } from "./pop-look";
import { popTile } from "./pop-theme";
import type { HeroItem } from "./hero";
import type { Appointment, GoogleCalendarEventWithAttribution, GroupEvent, HouseholdTask } from "./types";
import { setAppLocaleRegion } from "./locale";

// These labels are pinned to a US household; locale.test.ts covers how labels follow the region.
beforeAll(() => setAppLocaleRegion("US"));
afterAll(() => setAppLocaleRegion(null));

const TODAY = "2026-10-18"; // a Sunday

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

function taskWithKey(template_key: string | null): HouseholdTask {
  return { template_key } as HouseholdTask;
}

describe("feedDayLabel", () => {
  it("collapses past dates into Earlier", () => {
    expect(feedDayLabel("2026-10-01", TODAY)).toBe("Earlier");
    expect(feedDayLabel("2026-10-17", TODAY)).toBe("Earlier");
  });

  it("names today and tomorrow", () => {
    expect(feedDayLabel(TODAY, TODAY)).toBe("Today");
    expect(feedDayLabel("2026-10-19", TODAY)).toBe("Tomorrow");
  });

  it("uses the weekday inside the coming week, a short date past it", () => {
    expect(feedDayLabel("2026-10-21", TODAY)).toBe("Wednesday");
    expect(feedDayLabel("2026-10-24", TODAY)).toBe("Saturday");
    expect(feedDayLabel("2026-10-25", TODAY)).toBe("Sun, Oct 25");
  });
});

describe("groupFeedItems", () => {
  it("orders Earlier, then days, then undated, keeping item order inside a group", () => {
    const groups = groupFeedItems(
      [
        item({ id: "a", dueDate: "2026-10-19" }),
        item({ id: "b", dueDate: "2026-10-10", overdue: true }),
        item({ id: "c", dueDate: null }),
        item({ id: "d", dueDate: TODAY }),
        item({ id: "e", dueDate: "2026-10-16", overdue: true }),
        item({ id: "f", dueDate: TODAY }),
      ],
      TODAY
    );
    expect(groups.map((g) => [g.key, g.label, g.items.map((i) => i.id)])).toEqual([
      ["earlier", "Earlier", ["b", "e"]],
      [TODAY, "Today", ["d", "f"]],
      ["2026-10-19", "Tomorrow", ["a"]],
      ["none", "No date", ["c"]],
    ]);
  });

  it("returns no groups for no items", () => {
    expect(groupFeedItems([], TODAY)).toEqual([]);
  });
});

describe("heroItemSectionId", () => {
  it("maps each kind of item to the section whose tile it wears", () => {
    expect(heroItemSectionId(item())).toBe("household");
    expect(heroItemSectionId(item({ type: "appointment" }))).toBe("search");
    expect(heroItemSectionId(item({ type: "calendar" }))).toBe("calendar");
    expect(heroItemSectionId(item({ checklistHref: "/checklists/x" }))).toBe("checklists");
    expect(heroItemSectionId(item({ type: "reminder", task: taskWithKey("cost-reminder:c1:expiry") }))).toBe("costs");
    expect(heroItemSectionId(item({ type: "reminder", task: taskWithKey("doc-reminder:d1:expiry") }))).toBe("documents");
    expect(heroItemSectionId(item({ type: "reminder", task: taskWithKey("tracked-item-reminder:t1:expiry") }))).toBe("household");
  });
});

describe("todayProgress", () => {
  it("counts open and finished items", () => {
    expect(todayProgress([item({ done: true }), item(), item({ type: "appointment" })])).toEqual({ left: 2, done: 1, total: 3 });
    expect(todayProgress([])).toEqual({ left: 0, done: 0, total: 0 });
  });
});

describe("pickNowItem", () => {
  it("prefers the soonest timed open item", () => {
    const now = pickNowItem(
      [
        item({ id: "late", dueTime: "18:00" }),
        item({ id: "done", dueTime: "07:00", done: true }),
        item({ id: "soon", dueTime: "09:30" }),
        item({ id: "overdue", dueDate: "2026-10-15", overdue: true }),
      ],
      TODAY
    );
    expect(now?.id).toBe("soon");
  });

  it("falls back to an overdue to-do, then one due today", () => {
    expect(pickNowItem([item({ id: "today" }), item({ id: "old", dueDate: "2026-10-01", overdue: true })], TODAY)?.id).toBe("old");
    expect(pickNowItem([item({ id: "undated", dueDate: null }), item({ id: "today" })], TODAY)?.id).toBe("today");
  });

  it("never picks an undated or finished item", () => {
    expect(pickNowItem([item({ dueDate: null }), item({ done: true })], TODAY)).toBeNull();
  });
});

describe("pickNowQueue", () => {
  it("orders timed items soonest first, then overdue, then due today, without repeats", () => {
    const queue = pickNowQueue(
      [
        item({ id: "today-a" }),
        item({ id: "late", dueTime: "18:00" }),
        item({ id: "old", dueDate: "2026-10-01", overdue: true }),
        item({ id: "done", dueTime: "07:00", done: true }),
        item({ id: "undated", dueDate: null }),
        item({ id: "soon", dueTime: "09:30" }),
        item({ id: "old-timed", dueDate: "2026-10-12", dueTime: "20:00", overdue: true }),
        item({ id: "today-b" }),
      ],
      TODAY
    );
    expect(queue.map((i) => i.id)).toEqual(["old-timed", "soon", "late", "old", "today-a", "today-b"]);
  });

  it("caps the queue and always leads with pickNowItem", () => {
    const many = Array.from({ length: 12 }, (_, n) => item({ id: `t${n}` }));
    expect(pickNowQueue(many, TODAY)).toHaveLength(NOW_QUEUE_MAX);
    expect(pickNowQueue(many, TODAY, 3).map((i) => i.id)).toEqual(["t0", "t1", "t2"]);
    expect(pickNowQueue(many, TODAY)[0]).toBe(pickNowItem(many, TODAY));
  });

  it("is empty when nothing can take the card", () => {
    expect(pickNowQueue([item({ dueDate: null }), item({ done: true }), item({ dueDate: "2026-10-19" })], TODAY)).toEqual([]);
  });
});
describe("finished events", () => {
  // Local wall-clock times on TODAY, so the tests hold in any time zone.
  const at = (hhmm: string) => new Date(`${TODAY}T${hhmm}:00`);
  const groupEvent = (starts: string, ends: string | null, allDay = false) =>
    item({
      id: `ev-${starts}-${ends}`,
      type: "event",
      dueTime: allDay ? null : starts,
      groupEvent: { starts_at: at(starts).toISOString(), ends_at: ends ? at(ends).toISOString() : null, is_all_day: allDay } as GroupEvent,
    });

  it("ends at its end time, or an hour after it starts when it has none", () => {
    expect(heroItemEndsAt(groupEvent("10:00", "17:00"))?.getTime()).toBe(at("17:00").getTime());
    expect(heroItemEndsAt(groupEvent("10:00", null))?.getTime()).toBe(at("11:00").getTime());
    expect(heroItemEndsAt(groupEvent("10:00", "09:00"))?.getTime()).toBe(at("11:00").getTime());
  });

  it("never ends a to-do or an all-day event", () => {
    expect(heroItemEndsAt(item({ dueTime: "10:00" }))).toBeNull();
    expect(heroItemEndsAt(groupEvent("00:00", null, true))).toBeNull();
  });

  it("ends pulled calendar events and viewings too", () => {
    const gcal = item({
      type: "calendar",
      dueTime: "10:00",
      googleEvent: { starts_at: at("10:00").toISOString(), ends_at: at("12:30").toISOString(), is_all_day: false } as GoogleCalendarEventWithAttribution,
    });
    expect(heroItemEnded(gcal, at("12:29"))).toBe(false);
    expect(heroItemEnded(gcal, at("12:30"))).toBe(true);
    const viewing = item({ type: "appointment", dueTime: "10:00", appointment: { scheduled_at: at("10:00").toISOString() } as Appointment });
    expect(heroItemEnded(viewing, at("11:05"))).toBe(true);
  });

  it("leaves the Now card once over, while a running one and a late to-do stay", () => {
    const over = groupEvent("10:00", "17:00");
    const running = groupEvent("21:00", "22:00");
    const lateTodo = item({ id: "todo", dueTime: "09:00" });
    const queue = pickNowQueue([over, running, lateTodo], TODAY, undefined, at("21:40"));
    expect(queue.map((i) => i.id)).toEqual(["todo", running.id]);
    // Without a time the card keeps its old behaviour.
    expect(pickNowQueue([over], TODAY)).toHaveLength(1);
  });

  it("counts as done in today's progress", () => {
    const items = [groupEvent("10:00", "17:00"), item({ id: "todo" })];
    expect(todayProgress(items, at("21:40"))).toEqual({ left: 1, done: 1, total: 2 });
    expect(todayProgress(items, at("12:00"))).toEqual({ left: 2, done: 0, total: 2 });
  });

  it("does not hold back All clear once it is over", () => {
    const items = [groupEvent("10:00", "17:00"), item({ id: "todo" })];
    expect(earnedAllClear(items, "todo", null, TODAY, at("21:40"))).toBe(true);
    expect(earnedAllClear(items, "todo", null, TODAY, at("12:00"))).toBe(false);
  });
});

describe("nowQueueIndex", () => {
  const ids = ["a", "b", "c"];
  it("follows the head until the person pages, then stays on their item", () => {
    expect(nowQueueIndex(ids, null, 2)).toBe(0);
    expect(nowQueueIndex(ids, "b", 0)).toBe(1);
    expect(nowQueueIndex(["z", ...ids], "b", 1)).toBe(2);
  });

  it("keeps the position when the item leaves, so the next one takes its place", () => {
    expect(nowQueueIndex(["a", "c"], "b", 1)).toBe(1);
    expect(nowQueueIndex(["a", "b"], "c", 2)).toBe(1);
    expect(nowQueueIndex([], "c", 2)).toBe(0);
  });
});

describe("nowStackSteps (HOUP-913)", () => {
  it("goes along the today bar: a tap to the right only moves right", () => {
    // Guy's day: 8 cards, on the 2nd, tap the 7th. The short way round ran 2, 1, 8, 7.
    expect(nowStackSteps(1, 6, 8, "line")).toBe(5);
    expect(nowStackSteps(6, 1, 8, "line")).toBe(-5);
    expect(nowStackSteps(7, 0, 8, "line")).toBe(-7);
  });

  it("goes the short way round the deck for the strip, Next and Back", () => {
    expect(nowStackSteps(1, 6, 8, "round")).toBe(-3);
    expect(nowStackSteps(7, 0, 8, "round")).toBe(1);
    expect(nowStackSteps(0, 7, 8, "round")).toBe(-1);
    expect(nowStackSteps(0, 2, 8, "round")).toBe(2);
  });

  it("does not move for the same card, a lone card or a card out of range", () => {
    expect(nowStackSteps(3, 3, 8, "line")).toBe(0);
    expect(nowStackSteps(0, 0, 1, "round")).toBe(0);
    expect(nowStackSteps(0, 9, 8, "line")).toBe(0);
  });
});

describe("heroItemOpenTarget", () => {
  const task = { id: "t1", template_key: null } as HouseholdTask;
  it("opens a dated checklist's to-do on its checklist", () => {
    expect(heroItemOpenTarget(item({ task, checklistHref: "/checklists/c1" }))).toEqual({ kind: "route", href: "/checklists/c1" });
  });

  it("opens a reminder shown while Tasks isn't on its owner screen, other tasks in their editor", () => {
    expect(heroItemOpenTarget(item({ type: "reminder", task, opensAt: "/costs" }))).toEqual({ kind: "route", href: "/costs" });
    expect(heroItemOpenTarget(item({ task }))).toEqual({ kind: "task", task });
  });

  it("opens a viewing's listing and a pulled event in Google Calendar", () => {
    const appointment = { id: "a1", apartment_id: "apt1" } as Appointment;
    expect(heroItemOpenTarget(item({ type: "appointment", appointment }))).toEqual({ kind: "route", href: "/apartment/apt1" });
    const googleEvent = { id: "e1", html_link: "https://calendar.google.com/e1" } as GoogleCalendarEventWithAttribution;
    expect(heroItemOpenTarget(item({ type: "calendar", googleEvent }))).toEqual({ kind: "external", url: "https://calendar.google.com/e1" });
  });

  it("has nowhere to go for an event without a link", () => {
    const googleEvent = { id: "e1", html_link: null } as GoogleCalendarEventWithAttribution;
    expect(heroItemOpenTarget(item({ type: "calendar", googleEvent }))).toBeNull();
  });
});

describe("meterSegments", () => {
  it("draws one segment per item up to the cap", () => {
    expect(meterSegments(3, 7)).toEqual({ count: 7, filled: 3 });
    expect(meterSegments(0, 7)).toEqual({ count: 7, filled: 0 });
    expect(meterSegments(0, 0)).toEqual({ count: 0, filled: 0 });
  });

  it("scales a big day down to the cap", () => {
    expect(meterSegments(10, 20)).toEqual({ count: 10, filled: 5 });
    expect(meterSegments(20, 20)).toEqual({ count: 10, filled: 10 });
  });

  it("never rounds a real finish away, and fills the last segment only when everything is done", () => {
    expect(meterSegments(1, 25)).toEqual({ count: 10, filled: 1 });
    expect(meterSegments(0, 25)).toEqual({ count: 10, filled: 0 });
    expect(meterSegments(24, 25)).toEqual({ count: 10, filled: 9 });
    expect(meterSegments(25, 25)).toEqual({ count: 10, filled: 10 });
  });
});

describe("earnedAllClear", () => {
  const items = [item({ id: "a", done: true }), item({ id: "b" })];
  it("fires when the last open item is finished", () => {
    expect(earnedAllClear(items, "b", null, TODAY)).toBe(true);
    expect(earnedAllClear(items, "b", "2026-10-17", TODAY)).toBe(true);
  });

  it("stays quiet while something else is open, for an item off today's list, or once shown today", () => {
    expect(earnedAllClear([...items, item({ id: "c", type: "appointment" })], "b", null, TODAY)).toBe(false);
    expect(earnedAllClear(items, "zzz", null, TODAY)).toBe(false);
    expect(earnedAllClear(items, "a", null, TODAY)).toBe(false);
    expect(earnedAllClear(items, "b", TODAY, TODAY)).toBe(false);
  });
});

describe("feedRowWhen", () => {
  it("says nothing for an untimed item, since its day header names the day", () => {
    expect(feedRowWhen(item({ dueDate: "2026-10-19" }), TODAY)).toBeNull();
    expect(feedRowWhen(item({ dueDate: null }), TODAY)).toBeNull();
  });

  it("gives a timed item its time", () => {
    expect(feedRowWhen(item({ dueTime: "18:30" }), TODAY)).toEqual({ kind: "time", time: "18:30" });
  });

  it("counts how late an overdue item is", () => {
    expect(feedRowWhen(item({ dueDate: "2026-10-15", overdue: true }), TODAY)).toEqual({ kind: "overdue", text: "3d overdue" });
    expect(feedRowWhen(item({ dueDate: TODAY, dueTime: "08:00", overdue: true }), TODAY)).toEqual({ kind: "overdue", text: "Overdue" });
  });
});

describe("weekBoardColumns", () => {
  it("gives every day of the week a column, with Earlier, Later and No date around them", () => {
    const cols = weekBoardColumns(
      [
        item({ id: "a", dueDate: "2026-10-20" }),
        item({ id: "b", dueDate: "2026-10-12", overdue: true }),
        item({ id: "c", dueDate: null }),
        item({ id: "d", dueDate: TODAY }),
        item({ id: "e", dueDate: "2026-10-30" }),
      ],
      TODAY,
      "2026-12-31"
    );
    expect(cols.map((c) => [c.key, c.label, c.items.map((i) => i.id)])).toEqual([
      ["earlier", "Earlier", ["b"]],
      [TODAY, "Today", ["d"]],
      ["2026-10-19", "Tomorrow", []],
      ["2026-10-20", "Tuesday", ["a"]],
      ["2026-10-21", "Wednesday", []],
      ["2026-10-22", "Thursday", []],
      ["2026-10-23", "Friday", []],
      ["2026-10-24", "Saturday", []],
      ["later", "Later", ["e"]],
      ["none", "No date", ["c"]],
    ]);
    expect(cols[1].date).toBe(TODAY);
    expect(cols[0].date).toBeNull();
  });

  it("folds a run of empty days into one quiet column", () => {
    const cols = weekBoardColumns([item({ id: "d" }), item({ id: "a", dueDate: "2026-10-20" })], TODAY, "2026-12-31", 7, { collapseQuiet: true });
    expect(cols.map((c) => [c.key, c.label, c.quiet?.days ?? null])).toEqual([
      [TODAY, "Today", null],
      ["2026-10-19", "Tomorrow", null],
      ["2026-10-20", "Tuesday", null],
      ["quiet:2026-10-21", "Wed 21 to Sat 24", 4],
    ]);
  });

  it("stops at the range's end", () => {
    const cols = weekBoardColumns([item({ id: "d" })], TODAY, TODAY);
    expect(cols.map((c) => c.key)).toEqual([TODAY]);
  });
});

describe("heroItemEventDetails", () => {
  it("gives an event's place and same-day end time", () => {
    const start = new Date(2026, 9, 18, 17, 30).toISOString();
    const end = new Date(2026, 9, 18, 18, 15).toISOString();
    const groupEvent = { location: " Bar Idda ", starts_at: start, ends_at: end, is_all_day: false } as never;
    expect(heroItemEventDetails(item({ groupEvent }))).toEqual({ location: "Bar Idda", endsAt: "18:15", travelMode: null });
  });

  it("skips the end of an all-day event and has nothing for a to-do", () => {
    const groupEvent = { location: null, starts_at: "2026-10-18", ends_at: "2026-10-19", is_all_day: true } as never;
    expect(heroItemEventDetails(item({ groupEvent }))).toEqual({ location: null, endsAt: null, travelMode: null });
    expect(heroItemEventDetails(item())).toEqual({ location: null, endsAt: null, travelMode: null });
  });
});

describe("compareHeroItems", () => {
  const sorted = (items: HeroItem[], isToday: boolean) => [...items].sort((a, b) => compareHeroItems(a, b, isToday)).map((i) => i.id);

  it("sinks done rows and puts overdue first on Today", () => {
    const items = [
      item({ id: "done", done: true }),
      item({ id: "timed", dueTime: "09:00" }),
      item({ id: "overdue", overdue: true, dueTime: "18:00" }),
      item({ id: "untimed", title: "B" }),
      item({ id: "untimedA", title: "A" }),
    ];
    expect(sorted(items, true)).toEqual(["overdue", "untimedA", "untimed", "timed", "done"]);
  });

  it("goes by day on the longer ranges, undated last", () => {
    const items = [
      item({ id: "undated", dueDate: null }),
      item({ id: "tue", dueDate: "2026-10-20" }),
      item({ id: "mon-late", dueDate: "2026-10-19", dueTime: "20:00" }),
      item({ id: "mon-early", dueDate: "2026-10-19", dueTime: "08:00" }),
    ];
    expect(sorted(items, false)).toEqual(["mon-early", "mon-late", "tue", "undated"]);
  });
});

describe("feedLandingAfter", () => {
  const TOMORROW = "2026-10-19";
  const car = item({ id: "car", title: "Take the car in", dueDate: TOMORROW, dueTime: "08:00" });
  const bins = item({ id: "bins", title: "Bins out", dueDate: TOMORROW, dueTime: "19:00" });
  it("lands in its sorted place by time", () => {
    const vet = item({ id: "vet", title: "Book the vet", dueDate: TOMORROW, dueTime: "09:00" });
    expect(feedLandingAfter([car, bins], vet, false)).toBe("car");
  });
  it("lands at the top before every timed row when it has no time", () => {
    const filters = item({ id: "f", title: "Clean filters", dueDate: TOMORROW });
    expect(feedLandingAfter([car, bins], filters, false)).toBeNull();
  });
  it("lands last when it sorts last, and skips itself", () => {
    const late = item({ id: "late", title: "Lock up", dueDate: TOMORROW, dueTime: "22:00" });
    expect(feedLandingAfter([car, late, bins], late, false)).toBe("bins");
  });
  it("lands above done rows", () => {
    const done = item({ id: "d", title: "Water plants", dueDate: TOMORROW, done: true });
    const late = item({ id: "late", title: "Lock up", dueDate: TOMORROW, dueTime: "22:00" });
    expect(feedLandingAfter([car, bins, done], late, false)).toBe("bins");
  });
});

describe("feedRowFill", () => {
  it("fills by the day, and a goal in its own colour, also when it is done", () => {
    const look = POP_LOOKS.night;
    expect(feedRowFill(item({}), TODAY, TODAY, look)).toEqual({ tone: "today", fill: look.today });
    expect(feedRowFill(item({ done: true }), TODAY, TODAY, look)).toBeNull();
    const goal = { module: { id: "health" as const, href: "/health", completable: true, progress: { done: 2, total: 3, hue: "mint" as const } } };
    const fill = popTile("mint", look).cardFill;
    expect(feedRowFill(item(goal), TODAY, TODAY, look)?.fill).toBe(fill);
    expect(feedRowFill(item({ ...goal, done: true }), TODAY, TODAY, look)?.fill).toBe(fill);
  });
});

describe("feedRowTone (HOUP-837)", () => {
  const task = { id: "t1" } as HouseholdTask;
  it("fills a late to-do in Earlier", () => {
    expect(feedRowTone(item({ task, overdue: true }), "earlier", TODAY)).toBe("late");
  });
  it("leaves a to-do held by a wait unfilled in Earlier", () => {
    expect(feedRowTone(item({ task, overdue: false }), "earlier", TODAY)).toBeNull();
  });
  it("keeps today's fill and none for done rows", () => {
    expect(feedRowTone(item({ task }), TODAY, TODAY)).toBe("today");
    expect(feedRowTone(item({ task, done: true, overdue: true }), "earlier", TODAY)).toBeNull();
  });
});

describe('nowStackRankIds (HOUP-932)', () => {
  it('lists the card before, then a whole turn and one more', () => {
    expect(nowStackRankIds(['a', 'b', 'c'], 1, null)).toEqual(['a', 'b', 'c', 'a', 'b']);
  });
  it('has no card before a lone card', () => {
    expect(nowStackRankIds(['a'], 0, null)).toEqual([null, 'a', 'a']);
    expect(nowStackRankIds([], 0, null)).toEqual([]);
  });
  it('puts a leaving card on top of the queue', () => {
    expect(nowStackRankIds(['b', 'c'], 0, 'a')).toEqual([null, 'a', 'b', 'c', 'b']);
    expect(nowStackRankIds([], 0, 'a')).toEqual([null, 'a']);
  });
});

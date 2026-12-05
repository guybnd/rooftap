import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { eventInstant, localEventTimes, weekdayOf, zonedInstant } from "./event-times";
import { fakeAdmin } from "./fake-admin";
import { agendaTools } from "./tools/agenda-tools";
import { calendarTools } from "./tools/calendar-tools";

// The Assistant told a Sydney household that a 4:30 PM swim was Monday
// morning and a Tuesday plumber was Monday: event rows gave it UTC times only.
// Rows now carry the person's local day and clock, and a time the model
// writes without an offset is read in the person's zone.

const SYD = "Australia/Sydney";

describe("event times", () => {
  it("gives the local day and clock in the person's zone", () => {
    // 4:30 PM on Monday 7 Dec in Sydney (AEDT, +11) is 05:30 UTC the same day.
    expect(localEventTimes({ starts_at: "2026-12-07T05:30:00+00:00", ends_at: "2026-12-07T06:15:00+00:00" }, SYD)).toEqual({
      local_date: "2026-12-07",
      weekday: "Monday",
      local_start: "16:30",
      local_end: "17:15",
    });
    // 9 AM Tuesday in Sydney is still Monday in UTC.
    expect(localEventTimes({ starts_at: "2026-12-07T22:00:00Z" }, SYD)).toEqual({
      local_date: "2026-12-08",
      weekday: "Tuesday",
      local_start: "09:00",
    });
  });

  it("dates an all-day event by the person's day, with no clock", () => {
    // The apps store an all-day event as local midnight: 13:00 UTC the day before.
    expect(localEventTimes({ starts_at: "2026-12-08T13:00:00Z", is_all_day: true }, SYD)).toEqual({
      local_date: "2026-12-09",
      weekday: "Wednesday",
    });
  });

  it("reads a time with no offset as the person's wall clock", () => {
    expect(eventInstant("2026-12-08T09:00", SYD)).toBe("2026-12-07T22:00:00.000Z");
    expect(eventInstant("2026-12-08T09:00:00", SYD)).toBe("2026-12-07T22:00:00.000Z");
    expect(eventInstant("2026-12-09", SYD)).toBe("2026-12-08T13:00:00.000Z");
    // Winter, no daylight saving: +10.
    expect(eventInstant("2026-07-01T09:00", SYD)).toBe("2026-06-30T23:00:00.000Z");
    // An explicit offset or Z is kept.
    expect(eventInstant("2026-12-08T09:00:00+11:00", SYD)).toBe("2026-12-08T09:00:00+11:00");
    expect(eventInstant("2026-12-08T09:00:00Z", SYD)).toBe("2026-12-08T09:00:00Z");
  });

  it("finds weekdays and zone midnights", () => {
    expect(weekdayOf("2026-12-05")).toBe("Saturday");
    expect(zonedInstant("2026-12-05", "00:00", "UTC").toISOString()).toBe("2026-12-05T00:00:00.000Z");
    expect(zonedInstant("2026-12-05", "00:00", "America/New_York").toISOString()).toBe("2026-12-05T05:00:00.000Z");
  });
});

describe("event tools in the person's zone", () => {
  afterEach(() => vi.useRealTimers());

  const G = "g1";
  const ME = "u1";
  function setup(events: Record<string, unknown>[]) {
    const tables: Record<string, Record<string, unknown>[]> = {
      groups: [{ id: G }],
      group_members: [{ group_id: G, user_id: ME }],
      user_settings: [{ user_id: ME, timezone: SYD }],
      events,
    };
    const ctx = { admin: fakeAdmin(tables), userId: ME, groupId: G, enabled: new Set(["calendar"]) as never };
    const tools = [...calendarTools(ctx), ...agendaTools(ctx)];
    const run = async (name: string, args: Record<string, unknown>) => {
      const t = tools.find((x) => x.name === name)!;
      const result = await t.handler(z.object(t.inputSchema ?? {}).parse(args) as never);
      return JSON.parse(result.content[0].text);
    };
    return { tables, run };
  }
  const event = (id: string, starts_at: string) => ({
    id,
    group_id: G,
    created_by: ME,
    title: id,
    category: "general",
    starts_at,
    ends_at: null,
    is_all_day: false,
    private: false,
    deleted: false,
  });

  it("get_agenda says the swim is Monday 4:30 PM and the plumber Tuesday", async () => {
    // Saturday 5 Dec, 3 PM in Sydney.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T04:00:00Z"));
    const { run } = setup([
      event("swim", "2026-12-07T05:30:00.000Z"),
      event("plumber", "2026-12-07T22:00:00.000Z"),
      // Sunday 13 Dec 8 AM Sydney: past a 7-day window that ends Friday 11 Dec.
      event("late", "2026-12-12T21:00:00.000Z"),
    ]);
    const agenda = await run("get_agenda", {});
    expect(agenda.from).toBe("2026-12-05");
    expect(agenda.events.map((e: Record<string, string>) => [e.id, e.weekday, e.local_date, e.local_start])).toEqual([
      ["swim", "Monday", "2026-12-07", "16:30"],
      ["plumber", "Tuesday", "2026-12-08", "09:00"],
    ]);
    const upcoming = await run("get_upcoming_calendar_events", { days: 14 });
    expect(upcoming.map((e: Record<string, string>) => e.weekday)).toEqual(["Monday", "Tuesday", "Sunday"]);
  });

  it("create_event and update_event read a bare time in the person's zone", async () => {
    const { tables, run } = setup([]);
    const made = await run("create_event", { title: "Plumber", starts_at: "2026-12-08T09:00" });
    expect(made.starts_at).toBe("2026-12-07T22:00:00.000Z");
    expect(made.weekday).toBe("Tuesday");
    await run("update_event", { event_id: made.id, starts_at: "2026-12-08T10:30", ends_at: "2026-12-08T11:00" });
    expect(tables.events[0]).toMatchObject({ starts_at: "2026-12-07T23:30:00.000Z", ends_at: "2026-12-08T00:00:00.000Z" });
  });
});

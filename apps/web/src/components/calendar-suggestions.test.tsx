// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const events = [
  { id: "a", title: "Auction week", starts_at: "2026-12-25T00:00:00Z", is_all_day: true },
  { id: "b", title: "Open home", starts_at: "2026-12-25T02:00:00Z", is_all_day: false },
];
vi.mock("@/lib/api-client", () => ({ api: { fetch: async () => Response.json({ connected: true, suggestions: events, events }) } }));

import { CalendarSuggestions } from "./calendar-suggestions";

const zone = process.env.TZ;
beforeEach(() => {
  process.env.TZ = "America/Los_Angeles";
  vi.useFakeTimers({ now: new Date("2026-12-24T20:00:00Z"), toFake: ["Date"] });
});
afterEach(() => {
  process.env.TZ = zone;
  vi.useRealTimers();
});

it("shows an all-day event on its own date, with no made-up time", async () => {
  render(<CalendarSuggestions apartments={[]} />);
  // It is the 24th here, and Google's midnight for the 25th is still the 24th on this clock.
  expect((await screen.findByText("Auction week")).closest(".rounded-3xl")?.textContent).toMatch(/Tomorrow · All day/);
  expect(screen.getByText("Open home").closest(".rounded-3xl")?.textContent).toMatch(/Today · /);
});

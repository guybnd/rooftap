// @vitest-environment jsdom
// The Google Calendar panel's time zone, with only the server faked.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/lib/use-save-settings", () => ({ useSaveSettings: () => ({ save, failed: 0 }) }));
vi.mock("@/lib/api-client", () => ({
  api: {
    fetch: async (path: string) =>
      Response.json(path === "/api/calendar/status" ? { connected: true, settings: { selected_calendar_ids: [], keywords: [], suggest_mode: "keywords", default_import_visibility: "private" } } : { calendars: [] }),
  },
}));
const cache = vi.hoisted(() => ({ userSettings: {} as Record<string, unknown> }));
vi.mock("@/lib/data-cache", () => ({ useDataCache: () => cache }));

import { CalendarSetup } from "./calendar-setup";

afterEach(cleanup);

async function pick(settings: Record<string, unknown>, option: RegExp) {
  save.mockClear();
  cache.userSettings = settings;
  render(<CalendarSetup />);
  const field = await screen.findByRole("button", { name: "Timezone" });
  const shown = field.textContent;
  fireEvent.click(field);
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: option }));
  return shown;
}

it("pins the zone the device already had when it is picked", async () => {
  expect(await pick({ timezone: "Australia/Perth", timezone_chosen: false }, /^Australia\/Perth$/)).toBe("Follow this device (Australia/Perth)");
  expect(save).toHaveBeenCalledWith({ timezone: "Australia/Perth", timezone_chosen: true });
});

it("goes back to following the device", async () => {
  expect(await pick({ timezone: "Australia/Perth", timezone_chosen: true }, /^Follow this device$/)).toBe("Australia/Perth");
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ timezone_chosen: false }));
});

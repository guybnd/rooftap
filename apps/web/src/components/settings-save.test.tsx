// @vitest-environment jsdom
// The settings panels, with only the server faked: a choice made just before
// leaving is saved, and one that failed goes back to what is stored.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => ({ patches: [] as Record<string, unknown>[], fails: false }));
const said = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
    from: () => ({
      upsert: async (row: Record<string, unknown>) => {
        saved.patches.push(row);
        return { error: saved.fails ? { message: "server error" } : null };
      },
    }),
  }),
}));
const cache = vi.hoisted(() => ({ userSettings: { appointment_duration_minutes: 20 }, refresh: async () => {}, isOnline: true }));
vi.mock("@/lib/data-cache", () => ({ useDataCache: () => cache }));
vi.mock("@/lib/toast", () => ({ toast: { error: said, success: () => {} } }));

import { AppointmentSettings } from "./appointment-settings";
import { MorningSummarySettings } from "./morning-summary-settings";

// jsdom has no scrolling, which the time wheel uses.
Element.prototype.scrollTo = (() => {}) as typeof Element.prototype.scrollTo;

beforeEach(() => {
  vi.useFakeTimers();
  saved.patches = [];
  saved.fails = false;
  said.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const type = (value: string) => fireEvent.change(screen.getByRole("spinbutton"), { target: { value } });

describe("a settings panel", () => {
  it("saves a time picked just before leaving", async () => {
    const { container, unmount } = render(<MorningSummarySettings />);
    // The quick times are the only buttons that aren't switches.
    const chips = [...container.querySelectorAll("button")].filter((el) => /\d/.test(el.textContent ?? ""));
    fireEvent.click(chips[chips.length - 1]);
    unmount();
    await act(async () => void (await vi.advanceTimersByTimeAsync(2000)));
    expect(saved.patches).toEqual([expect.objectContaining({ morning_summary_at: expect.any(String) })]);
  });

  it("says so and goes back to the stored value when the save fails", async () => {
    saved.fails = true;
    render(<AppointmentSettings />);
    type("45");
    await act(async () => void (await vi.advanceTimersByTimeAsync(2000)));
    expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe("20");
    expect(said).toHaveBeenCalledWith("Couldn't save that setting. Try again");
  });
});

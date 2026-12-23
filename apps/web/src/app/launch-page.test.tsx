// @vitest-environment jsdom

// Where a start at "/" lands: the account's "Open on launch", else the last
// tile used, else Home, and never what another person left in this browser.
import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, error: null as { message: string } | null }));
const replace = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ replace }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/use-save-settings", () => ({}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "kim" } }, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.row, error: db.error }) }) }) }),
  }),
}));
vi.mock("@homeup/core", async (original) => ({ ...(await original<typeof import("@homeup/core")>()), useTableRealtime: () => {} }));

const { default: LaunchPage } = await import("./page");

beforeEach(() => {
  localStorage.clear();
  replace.mockClear();
  db.row = null;
  db.error = null;
});
afterEach(() => localStorage.clear());

const opens = async () => {
  render(<LaunchPage />);
  await waitFor(() => expect(replace).toHaveBeenCalled());
  return replace.mock.calls.at(-1)?.[0];
};

it("opens the tile picked in Open on launch", async () => {
  db.row = { default_section: "recipes", last_used_section: "groceries" };
  expect(await opens()).toBe("/recipes");
});

it("opens the last tile used when nothing was picked", async () => {
  db.row = { default_section: null, last_used_section: "groceries" };
  expect(await opens()).toBe("/groceries");
});

it("opens Home for a new person, whatever this browser kept of the last one", async () => {
  localStorage.setItem("homeup_last_used_section", "costs");
  localStorage.setItem("homeup_hidden_sections", '["costs","recipes"]');
  expect(await opens()).toBe("/home");
  expect(localStorage.getItem("homeup_hidden_sections")).toBe("[]");
});

it("keeps to the pick from last time when the account cannot be read", async () => {
  localStorage.setItem("homeup_open_on_launch", "recipes");
  db.error = { message: "503" };
  expect(await opens()).toBe("/recipes");
});

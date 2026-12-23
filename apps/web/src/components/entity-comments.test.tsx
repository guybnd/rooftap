// @vitest-environment jsdom
// With no connection the comments sheet said "No comments yet" about an item
// that has some.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const answer = vi.hoisted(() => ({ data: null as unknown, error: { message: "Failed to fetch" } as unknown }));
vi.mock("@/lib/supabase/client", () => {
  const query = { select: () => query, eq: () => query, order: async () => ({ ...answer }) };
  const client = { from: () => query };
  return { createClient: () => client };
});
vi.mock("@/lib/data-cache", () => ({ useDataCache: () => ({ memberProfiles: {}, currentUserId: null }) }));

import { EntityComments } from "./entity-comments";

afterEach(cleanup);

describe("EntityComments", () => {
  it("says the comments could not load, and shows them after Try again", async () => {
    render(<EntityComments table="household_task_comments" fkColumn="household_task_id" entityId="t1" />);
    await act(async () => {});
    expect(screen.queryByText(/No comments yet/)).toBeNull();
    expect(screen.getByText("Couldn't load comments")).toBeTruthy();
    Object.assign(answer, { data: [{ id: "c1", user_id: "noa", content: "Gate is fixed", created_at: "2026-12-20T00:00:00Z" }], error: null });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await act(async () => {});
    expect(screen.getByText("Gate is fixed")).toBeTruthy();
  });
});

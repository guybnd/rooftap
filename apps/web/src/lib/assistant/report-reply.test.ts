import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/feedback", () => ({ submitFeedback: vi.fn(async () => ({ id: "f1", issueUrl: null })) }));

import { REPORT_REPLY_SOURCE } from "@homeup/core";
import { submitFeedback } from "@/lib/feedback";
import { reportReply, type AssistantContext } from "./service";

// A table read: select("*").eq(...).eq(...)[.eq(...)].maybeSingle() answers the row whose fields match.
function fakeAdmin(tables: Record<string, Record<string, unknown>[]>) {
  return {
    from(table: string) {
      const where: Record<string, unknown> = {};
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => ((where[k] = v), q),
        maybeSingle: async () => ({ data: (tables[table] ?? []).find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) ?? null }),
      };
      return q;
    },
  };
}

const conversations = [
  { id: "mine", group_id: "g", kind: "private", owner_id: "u1", deleted: false },
  { id: "theirs", group_id: "g", kind: "private", owner_id: "u2", deleted: false },
  { id: "house", group_id: "g", kind: "household", owner_id: null, deleted: false },
];
const messages = [
  { id: "r1", conversation_id: "mine", group_id: "g", role: "assistant", content: "Milk is on the list." },
  { id: "r2", conversation_id: "theirs", group_id: "g", role: "assistant", content: "Their private answer." },
  { id: "r3", conversation_id: "house", group_id: "g", role: "assistant", content: "Bins go out tonight." },
  { id: "q1", conversation_id: "mine", group_id: "g", role: "user", content: "add milk" },
  { id: "x1", conversation_id: "elsewhere", group_id: "other", role: "assistant", content: "Another home." },
];
const ctx = { admin: fakeAdmin({ assistant_messages: messages, assistant_conversations: conversations }), userId: "u1", groupId: "g" } as unknown as AssistantContext;

describe("reportReply", () => {
  beforeEach(() => vi.mocked(submitFeedback).mockClear());

  it("sends the reply and the reason to the inbox, and keeps the reply out of the issue", async () => {
    expect(await reportReply(ctx, "r1", "  Wrong item  ")).toEqual({ ok: true });
    const input = vi.mocked(submitFeedback).mock.calls[0][1];
    expect(input).toMatchObject({ userId: "u1", groupId: "g", source: REPORT_REPLY_SOURCE });
    expect(input.message).toContain("Wrong item");
    expect(input.message).toContain("Milk is on the list.");
    expect(input.issueMessage).not.toContain("Milk");
  });

  it("takes a reply in the household chat", async () => {
    expect(await reportReply(ctx, "r3", "")).toEqual({ ok: true });
  });

  it("refuses another member's private chat, another home, and a person's own message", async () => {
    for (const id of ["r2", "x1", "q1", "missing"]) expect(await reportReply(ctx, id, "")).toMatchObject({ ok: false, status: 404 });
    expect(submitFeedback).not.toHaveBeenCalled();
  });
});

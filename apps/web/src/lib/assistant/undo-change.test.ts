import { beforeEach, describe, expect, it, vi } from "vitest";

const ownUndo = vi.fn(async (_args: unknown) => ({ content: [{ type: "text", text: '{"ok":true}' }] }));
const handler = vi.fn(async (_args: unknown) => ({ content: [{ type: "text", text: '{"ok":true}' }] }));
vi.mock("@/lib/mcp/household-tools", async () => {
  const { z } = await import("zod");
  return {
    householdTools: () => [
      { name: "delete_cost_item", inputSchema: { cost_item_id: z.string() }, handler },
      { name: "update_documents", inputSchema: { documents: z.array(z.unknown()) }, handler, undo: { inputSchema: { document_id: z.string() }, handler: ownUndo } },
      { name: "unlink_document", inputSchema: { document_id: z.string(), to: z.string(), item_id: z.string() }, handler },
    ],
  };
});
vi.mock("./service", () => ({ findConversation: vi.fn(async () => ({ id: "conv1" })) }));

const { undoChange } = await import("./undo-change");

type Row = { id: string; role: string; user_id: string; conversation_id: string; proposal: unknown };
function admin(row: Row | null) {
  const update = vi.fn((_v: unknown) => ({ eq: vi.fn(async () => ({ error: null })) }));
  const client = {
    from: vi.fn(() => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row }) }) }) }),
      update,
    })),
  };
  return { client, update };
}
const cost = { tool: "create_cost_item", module: "costs", verb: "added", id: "c1", summary: "Add Home insurance", undo: { tool: "delete_cost_item", args: { cost_item_id: "c1" } } };
const reply = (changes: unknown[], user = "u1"): Row => ({ id: "m1", role: "assistant", user_id: user, conversation_id: "conv1", proposal: { items: [], changes } });
const ctx = (a: ReturnType<typeof admin>) =>
  ({ admin: a.client, userId: "u1", groupId: "g1", isOwner: false, enabled: new Set(["costs", "documents", "assistant"]), access: "unlimited" }) as never;

beforeEach(() => handler.mockClear());

describe("undoChange", () => {
  it("runs the opposite change the reply holds and marks it undone", async () => {
    const a = admin(reply([cost]));
    const out = await undoChange(ctx(a), "m1", 0);
    expect(handler).toHaveBeenCalledWith({ cost_item_id: "c1" });
    expect(out).toMatchObject({ ok: true, change: { undone: true } });
    expect((a.update.mock.calls[0][0] as { proposal: { changes: { undone?: boolean }[] } }).proposal.changes[0].undone).toBe(true);
  });

  it("takes back a change the person approved, counted after the reply's own", async () => {
    const row = { ...reply([{ ...cost, id: "own" }]), proposal: { changes: [{ ...cost, id: "own" }], items: [{ tool: "create_cost_item", changes: [cost] }] } };
    const a = admin(row);
    expect(await undoChange(ctx(a), "m1", 1)).toMatchObject({ ok: true, change: { id: "c1", undone: true } });
    const saved = (a.update.mock.calls[0][0] as { proposal: { changes: { undone?: boolean }[]; items: { changes: { undone?: boolean }[] }[] } }).proposal;
    expect(saved.changes[0].undone).toBeUndefined();
    expect(saved.items[0].changes[0].undone).toBe(true);
  });

  it("runs a tool's own way back when it has one, never the tool again", async () => {
    const change = { tool: "update_documents", module: "documents", verb: "changed", id: "d1", summary: "x", undo: { tool: "update_documents", args: { document_id: "d1" } } };
    expect(await undoChange(ctx(admin(reply([change]))), "m1", 0)).toMatchObject({ ok: true });
    expect(ownUndo).toHaveBeenCalledWith({ document_id: "d1" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("only for the person whose turn it was", async () => {
    expect(await undoChange(ctx(admin(reply([cost], "someone-else"))), "m1", 0)).toMatchObject({ ok: false, status: 404 });
    expect(handler).not.toHaveBeenCalled();
  });

  it("never runs a tool Undo may not run, even if the stored reply names one", async () => {
    const bad = { ...cost, undo: { tool: "delete_contact", args: { contact_id: "x" } } };
    expect(await undoChange(ctx(admin(reply([bad]))), "m1", 0)).toMatchObject({ ok: false, status: 400 });
    expect(handler).not.toHaveBeenCalled();
  });

  it("a change with no Undo, or one taken back already, runs nothing", async () => {
    expect(await undoChange(ctx(admin(reply([{ ...cost, undo: null }]))), "m1", 0)).toMatchObject({ ok: false, status: 400 });
    expect(await undoChange(ctx(admin(reply([{ ...cost, undone: true }]))), "m1", 0)).toMatchObject({ ok: true });
    expect(handler).not.toHaveBeenCalled();
  });

  it("not while the section is off", async () => {
    const a = admin(reply([cost]));
    const off = { ...(ctx(a) as object), enabled: new Set(["documents"]) } as never;
    expect(await undoChange(off, "m1", 0)).toMatchObject({ ok: false, status: 409 });
  });
});

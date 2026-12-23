import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/member-names", () => ({ memberNames: vi.fn(async () => new Map([["ava", "Ava"], ["noa", "Noa"]])) }));
vi.mock("@/lib/admin-config", () => ({ resolveServerKey: vi.fn(async () => null), resolveServerKeys: vi.fn(async () => () => null) }));

import { fakeAdmin } from "../mcp/fake-admin";
import type { AssistantBrain } from "./provider";
import type { LlmClient, LlmStep } from "./llm";
import { conversationMessages, decideProposal, runChat, THREAD_PAGE, type AssistantContext, type ChatInput } from "./service";

// Whole turns against an in-memory database with a scripted model: what a
// message changes, and what sending it again must not change twice.

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
const ctx = (userId: string) =>
  ({ admin: fakeAdmin(tables), userId, groupId: "g1", isOwner: false, access: "unlimited", tier: "free", enabled: new Set(["assistant", "household", "groceries"]) }) as unknown as AssistantContext;
const brain = { provider: "gemini", connection: {}, chatModel: "m", quickModel: "q", free: true, keySource: "household" } as unknown as AssistantBrain;

type Step = Partial<LlmStep> | Error;
let modelCalls = 0;
const scripted = (...steps: Step[]): LlmClient => {
  let i = 0;
  return async () => {
    modelCalls++;
    const step = steps[Math.min(i++, steps.length - 1)];
    if (step instanceof Error) throw step;
    return { text: "", toolCalls: [], inputTokens: 1, outputTokens: 1, ...step };
  };
};
const addTask = (title: string, id = "c1") => ({ toolCalls: [{ id, name: "create_task", args: { title } }] });
const ask = (input: ChatInput, llm: LlmClient, who = "ava") => runChat(ctx(who), input, { brain, llm });
const tasks = () => tables.household_tasks.map((t) => t.title);
const said = (out: Awaited<ReturnType<typeof runChat>>) => (out.ok ? out.messages.at(-1)!.content : out.error);
const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const CONVERSATION = { id: "conv", group_id: "g1", owner_id: "ava", kind: "chat", title: "Chat", pinned: false, summary: null, deleted: false, closes_at: null, last_active_at: "2026-12-23T00:00:00.000Z" };
const HOUSEHOLD = { ...CONVERSATION, id: "home", owner_id: null, kind: "household", helper: null };

beforeEach(() => {
  modelCalls = 0;
  tables = {
    group_members: [{ group_id: "g1", user_id: "ava" }, { group_id: "g1", user_id: "noa" }],
    assistant_settings: [{ group_id: "g1", trust: { household: "act", groceries: "act" } }],
    assistant_conversations: [{ ...CONVERSATION }, { ...HOUSEHOLD }],
    assistant_messages: [],
    household_tasks: [],
  };
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a turn that stops after a change", () => {
  const input: ChatInput = { text: "add renew passport", conversationId: "conv", messageId: ID };

  it("says what it did instead of an error, with the change on its card", async () => {
    const out = await ask(input, scripted(addTask("Renew passport"), new Error("model overloaded")));
    expect(out.ok).toBe(true);
    expect(said(out)).toMatch(/^Done: Add "Renew passport" to Tasks\. Then the AI model stopped answering/);
    expect(out.ok && out.messages.at(-1)!.changes).toMatchObject([{ tool: "create_task", verb: "added" }]);
    expect(tables.assistant_messages.map((m) => m.role)).toEqual(["user", "assistant", "tool", "assistant"]);
    expect(tables.assistant_messages[0].proposal).toBeNull();
  });

  it("answers the same message sent again with that reply, and changes nothing more", async () => {
    const first = await ask(input, scripted(addTask("Renew passport"), new Error("model overloaded")));
    modelCalls = 0;
    const second = await ask(input, scripted(addTask("Renew passport")));
    expect(tasks()).toEqual(["Renew passport"]);
    expect(modelCalls).toBe(0);
    expect(said(second)).toBe(said(first));
    expect(second.ok && second.replayed).toBe(true);
  });

  it("starts no second chat when the first message of a new one is sent again", async () => {
    const fresh: ChatInput = { text: "add renew passport", kind: "chat", messageId: ID };
    const first = await ask(fresh, scripted(addTask("Renew passport"), { text: "Added." }));
    const second = await ask(fresh, scripted(addTask("Renew passport")));
    expect(tables.assistant_conversations).toHaveLength(3);
    expect(second.ok && first.ok && second.conversation.id === first.conversation.id).toBe(true);
    expect(tasks()).toEqual(["Renew passport"]);
  });

  it("runs again when the first try changed nothing, on the same line of the chat", async () => {
    const first = await ask(input, scripted(new Error("model overloaded")));
    expect(first.ok).toBe(false);
    const second = await ask(input, scripted(addTask("Renew passport"), { text: "Added it." }));
    expect(said(second)).toBe("Added it.");
    expect(tasks()).toEqual(["Renew passport"]);
    expect(tables.assistant_messages.filter((m) => m.role === "user")).toHaveLength(1);
  });

  it("runs a message once when it arrives twice at the same time", async () => {
    const slow = (label: string): LlmClient => {
      let step = 0;
      return async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        const answer = step++ === 0 ? addTask("Renew passport", label) : { text: "Added it." };
        return { text: "", toolCalls: [], inputTokens: 1, outputTokens: 1, ...answer };
      };
    };
    const both = await Promise.all([ask(input, slow("a")), ask(input, slow("b"))]);
    expect(tasks()).toEqual(["Renew passport"]);
    expect(both.map(said)).toEqual(["Added it.", "Added it."]);
  });
});

describe("a change that got no answer", () => {
  const input: ChatInput = { text: "add renew passport", conversationId: "conv", messageId: ID };
  /** The database keeps the row, and the connection drops before it says so. */
  const dropAnswers = () => {
    const rows = tables.household_tasks;
    const push = rows.push.bind(rows);
    rows.push = (...added) => {
      push(...added);
      throw new TypeError("fetch failed");
    };
  };

  it("is not taken for nothing when the model then fails, so trying again makes no second one", async () => {
    dropAnswers();
    const out = await ask(input, scripted(addTask("Renew passport"), new Error("model overloaded")));
    expect(said(out)).toMatch(/^I can't tell if this went through, so check before you ask again: Add "Renew passport" to Tasks\./);
    await ask(input, scripted(addTask("Renew passport")));
    expect(tasks()).toEqual(["Renew passport"]);
  });

  it("is said to be uncertain when it was approved on a card", async () => {
    tables.assistant_settings[0].trust = { household: "ask" };
    const held = await ask(input, scripted(addTask("Renew passport"), { text: "Shall I?" }));
    dropAnswers();
    const decided = await decideProposal(ctx("ava"), held.ok ? held.messages.at(-1)!.id : "", "confirm");
    expect(decided.ok && decided.outcome?.content).toBe(`I can't tell if this went through, so check before you ask again: Add "Renew passport" to Tasks.`);
  });
});

describe("a turn the server never finished", () => {
  const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
  /** What a turn cut off part way leaves: its message, with the changes it had begun. */
  const cutOff = (over: Row = {}, minutes = 2) => {
    const calls = [
      { tool: "create_task", module: "household", args: { title: "Renew passport" }, ok: true, result: '{"id":"t1","title":"Renew passport"}' },
      { tool: "create_task", module: "household", args: { title: "Book flights" } },
    ];
    tables.household_tasks.push({ id: "t1", group_id: "g1", title: "Renew passport", private: false, deleted: false });
    tables.assistant_messages.push({
      id: ID, conversation_id: "conv", group_id: "g1", user_id: "ava", role: "user", content: "add renew passport", channel: "app",
      created_at: minutesAgo(minutes), proposal: { turn: { state: "running", started: minutesAgo(minutes), calls } }, ...over,
    });
  };

  it("tells the person what went through when they send it again", async () => {
    cutOff();
    const out = await ask({ text: "add renew passport", conversationId: "conv", messageId: ID }, scripted(addTask("Renew passport")));
    expect(said(out)).toBe(
      'Done: Add "Renew passport" to Tasks. I can\'t tell if this went through, so check before you ask again: Add "Book flights" to Tasks. ' +
        "Then the connection was lost, so anything else you asked for isn't done."
    );
    expect(tasks()).toEqual(["Renew passport"]);
    expect(modelCalls).toBe(0);
  });

  it("does so for an app that sends no id too", async () => {
    cutOff();
    const again = { text: "add renew passport", conversationId: "conv" } as const;
    expect(said(await ask(again, scripted(addTask("Renew passport"))))).toMatch(/^Done: Add "Renew passport"/);
    expect(tasks()).toEqual(["Renew passport"]);
    // Once told, the same words are a new ask.
    await ask(again, scripted(addTask("Renew passport"), { text: "Added." }));
    expect(tasks()).toHaveLength(2);
  });

  it("takes the same words with an id of their own as a new message, also while the first runs", async () => {
    cutOff({ conversation_id: "home", channel: "telegram" }, 0);
    const second = { text: "add renew passport", kind: "household", channel: "telegram", messageId: "7c9e6679-7425-40de-944b-e07fc1f90ae7" } as const;
    expect(said(await ask(second, scripted(addTask("Renew passport"), { text: "Added another." })))).toBe("Added another.");
    expect(tasks()).toHaveLength(2);
  });

  it("lets the model know what it did when something else is asked", async () => {
    cutOff({}, 60);
    let seen = "";
    const llm: LlmClient = async (req) => {
      seen = req.messages.map((m) => `${m.role}: ${m.content}`).join("\n");
      return { text: "Yes.", toolCalls: [], inputTokens: 1, outputTokens: 1 };
    };
    await ask({ text: "is it on the list?", conversationId: "conv" }, llm);
    expect(seen).toMatch(/user: add renew passport\nassistant: Done: Add "Renew passport" to Tasks/);
  });

  it("never answers with someone else's message, whatever id is sent", async () => {
    cutOff({ user_id: "noa", conversation_id: "home" });
    const out = await ask({ text: "add renew passport", conversationId: "conv", messageId: ID }, scripted({ text: "Sure." }));
    expect(said(out)).toBe("Sure.");
    expect(tables.assistant_messages.filter((m) => m.id === ID)).toHaveLength(1);
  });
});

describe("a change asked for in the household chat", () => {
  const propose = async (args: Row) => {
    tables.assistant_settings[0].trust = { household: "ask" };
    const out = await ask({ text: "@Rooftap add a to-do", kind: "household" }, scripted({ toolCalls: [{ id: "c1", name: "create_task", args }] }, { text: "Shall I?" }));
    if (!out.ok) throw new Error(out.error);
    return out.messages.at(-1)!.id;
  };

  it("is the asker's and shared, whoever says yes", async () => {
    const id = await propose({ title: "Call the plumber" });
    expect(await decideProposal(ctx("noa"), id, "confirm")).toMatchObject({ ok: true });
    expect(tables.household_tasks[0]).toMatchObject({ title: "Call the plumber", private: false, assigned_to: "ava" });
  });

  it("asked for as Just me, is the asker's alone", async () => {
    const id = await propose({ title: "Noa's present", private: true });
    await decideProposal(ctx("noa"), id, "confirm");
    expect(tables.household_tasks[0]).toMatchObject({ private: true, assigned_to: "ava" });
  });

  it("goes to the one who said yes when the asker has left", async () => {
    const id = await propose({ title: "Call the plumber" });
    tables.group_members = tables.group_members.filter((m) => m.user_id !== "ava");
    await decideProposal(ctx("noa"), id, "confirm");
    expect(tables.household_tasks[0]).toMatchObject({ private: false, assigned_to: "noa" });
  });

  it("stays unmade when either of them may only look things up", async () => {
    const id = await propose({ title: "Call the plumber" });
    tables.assistant_member_limits = [{ group_id: "g1", user_id: "ava", read_only: true }];
    await decideProposal(ctx("noa"), id, "confirm");
    expect(tables.household_tasks).toEqual([]);
  });
});

describe("a long chat", () => {
  it("reads its newest messages, and the older ones a page at a time", async () => {
    const at = (i: number) => new Date(Date.UTC(2026, 11, 1) + i * 60_000).toISOString();
    tables.assistant_messages = Array.from({ length: THREAD_PAGE + 20 }, (_, i) => ({
      id: `m${i + 1}`, conversation_id: "conv", group_id: "g1", user_id: "ava", role: i % 2 ? "assistant" : "user", content: `message ${i + 1}`, channel: "app", created_at: at(i),
    }));
    tables.assistant_messages.push({ id: "tool", conversation_id: "conv", group_id: "g1", user_id: "ava", role: "tool", content: "{}", tool_calls: {}, created_at: at(9999) });
    const newest = await conversationMessages(ctx("ava"), "conv");
    expect([newest.messages[0].content, newest.messages.at(-1)!.content, newest.messages.length, newest.more]).toEqual(["message 21", "message 520", THREAD_PAGE, true]);
    const older = await conversationMessages(ctx("ava"), "conv", { before: newest.messages[0].created_at });
    expect([older.messages[0].content, older.messages.at(-1)!.content, older.more]).toEqual(["message 1", "message 21", false]);
  });
});

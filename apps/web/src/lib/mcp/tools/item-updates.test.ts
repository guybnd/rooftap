import { describe, expect, it } from "vitest";
import type { ToolData } from "../tool-data";
import { latestUpdates, updateTags, waitingInput, waitingNotes } from "./item-updates";

// HOUP-837: Waiting on from the Assistant follows the app's rules.
const ME = "me";
const contacts = [
  { id: "c-shared", name: "Mira Levi", role: "Insurance broker", private: false, created_by: "other" },
  { id: "c-mine", name: "My lawyer", role: null, private: true, created_by: ME },
];
const db = { viewer: { userId: ME, groupId: "g", shared: false }, rows: async () => contacts } as unknown as ToolData;

describe("waitingInput", () => {
  it("links a contact the person can see, by name or id, and keeps the start date", async () => {
    const r = await waitingInput(db, { waiting_since: "2026-12-01T00:00:00Z" }, null, "mira levi", true);
    expect(r).toEqual({ patch: { waiting_on_contact_id: "c-shared", waiting_on_name: null, waiting_since: "2026-12-01T00:00:00Z" } });
  });
  it("puts a Just me contact only on the owner's private item", async () => {
    expect("error" in (await waitingInput(db, { private: false }, null, "c-mine", true))).toBe(true);
    const ok = await waitingInput(db, { private: true }, ME, "c-mine", true);
    expect("patch" in ok && ok.patch.waiting_on_contact_id).toBe("c-mine");
  });
  it("takes any other name as typed, and contacts off as typed too", async () => {
    const r = await waitingInput(db, {}, null, "the bank", true);
    expect("patch" in r && r.patch).toMatchObject({ waiting_on_contact_id: null, waiting_on_name: "the bank" });
    const off = await waitingInput(db, {}, null, "Mira Levi", false);
    expect("patch" in off && off.patch.waiting_on_contact_id).toBeNull();
  });
  it("null ends the wait", async () => {
    expect(await waitingInput(db, { waiting_since: "x" }, null, null, true)).toEqual({ patch: { waiting_on_contact_id: null, waiting_on_name: null, waiting_since: null } });
  });
});

describe("waitingNotes", () => {
  it("names a visible contact and says Someone for one the person can't see", async () => {
    const notes = await waitingNotes(
      db,
      [
        { id: "a", waiting_on_contact_id: "c-shared", waiting_since: "2026-12-01T00:00:00Z" },
        { id: "b", waiting_on_contact_id: "c-hidden", waiting_since: "2026-12-01T00:00:00Z" },
        { id: "c" },
      ],
      true,
      "America/New_York",
    );
    // Midnight UTC is the evening before in New York.
    expect(notes.get("a")?.since).toBe("2026-11-30");
    expect(notes.get("a")?.who).toBe("Mira, broker");
    expect(notes.get("b")?.who).toBe("Someone");
    expect(notes.has("c")).toBe(false);
  });
});

describe("latestUpdates", () => {
  it("dates an update by the reader's own day", async () => {
    const rows = [{ id: "u", user_id: ME, content: "Called them", created_at: "2026-12-01T21:00:00Z", household_task_id: "t" }];
    const updates = { rows: async () => rows } as unknown as ToolData;
    const dateIn = async (zone: string) => (await latestUpdates(updates, "household_task", ["t"], () => "you", zone)).get("t")?.[0].date;
    expect(await dateIn("Australia/Sydney")).toBe("2026-12-02");
    expect(await dateIn("America/New_York")).toBe("2026-12-01");
  });
});

describe("updateTags (HOUP-876 on updates)", () => {
  const names = new Map([["a", "Guy"], ["b", "Tegan"], ["c", "Noa"]]);
  it("tags members who can see a shared item and adds @Name to the text", () => {
    expect(updateTags(names, { private: false }, "a", ["tegan"], "Sent the form")).toEqual({ ids: ["b"], content: "@Tegan Sent the form" });
  });
  it("keeps the text when it already names the tag", () => {
    expect(updateTags(names, {}, "a", ["@Tegan"], "@Tegan can you call?")).toEqual({ ids: ["b"], content: "@Tegan can you call?" });
  });
  it("refuses a name who cannot see a Just me item, the writer, or a stranger", () => {
    expect(updateTags(names, { private: true, owner: "a" }, "a", ["Tegan"], "x")).toHaveProperty("error");
    expect(updateTags(names, {}, "a", ["Guy"], "x")).toHaveProperty("error");
    expect(updateTags(names, {}, "a", ["Mira"], "x")).toHaveProperty("error");
  });
});

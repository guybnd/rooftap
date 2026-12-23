import { z } from "zod";
import type { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_TIME_ZONE, addDaysISO, findMember, type ModuleId } from "@homeup/core";
import { memberNames } from "@/lib/member-names";
import { personTimeZone, todayIn } from "@/lib/person-time-zone";
import { outcomeUnknown } from "@/lib/unknown-outcome";
import { toolData, type ToolData } from "./tool-data";

// The shared parts of the Assistant's household tools: the tool types, the
// result shapes, a few helpers, and the tool() registrar that answers "no
// household" and turns a thrown error into a tool error. Each file in tools/
// builds one tile's tools with it (scripts/new-module.mjs writes one too).
// Household data is read and written through `db` (tool-data.ts), which
// applies each table's privacy rule; a tool file never calls admin.from().

export type Admin = ReturnType<typeof createAdminClient>;
export type Row = Record<string, unknown>;

/** The `{ content, isError }` shape MCP tools return. */
export interface ToolResult {
  content: { type: "text"; text: string }[];
  isError?: boolean;
  /** With isError: no answer came, so the change may have been made all the same. */
  unsure?: boolean;
  [key: string]: unknown;
}

export interface HouseholdTool {
  name: string;
  description: string;
  /** Zod raw shape, as MCP's registerTool takes it. Absent for tools with no input. */
  inputSchema?: z.ZodRawShape;
  // Each handler's argument type is tied to its own inputSchema, which a
  // shared list type can't re-derive, so the list holds them untyped; each
  // tool() call site still type-checks its own handler literal.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (args: any) => Promise<ToolResult>;
  /**
   * The way back for one item this tool changed, with what the tool answered
   * for it (`undo` in its items). Only the Undo button runs it (lib/assistant/
   * undo-change.ts): the model and connected apps never see it.
   */
  undo?: Pick<HouseholdTool, "inputSchema" | "handler">;
}

/** An app connected over MCP. */
export interface AppConnection {
  /** "oauth:<id>" or "pat:<id>". An upload by link belongs to the connection that started it. */
  id: string;
  /** What the app calls itself, shown on files it adds. */
  app: string | null;
}

export interface HouseholdToolContext {
  admin: Admin;
  userId: string;
  groupId: string | null;
  /** The household's switched-on modules; task tools hide reminders whose owner module is off. */
  enabled: ReadonlySet<ModuleId>;
  /** The connected app asking (the MCP route sets it). None in the app's own chat. */
  connection?: AppConnection;
  /** The device asking (cook mode sends it), so a timer the tools start rings there. */
  deviceId?: string | null;
  /**
   * The turn is in the household's shared chat, read by every member: tools
   * leave out anything kept from anyone (gift surprises) and every "Just me"
   * row, not just what is kept from this person.
   */
  shared?: boolean;
  /**
   * A device anyone in the room can hear: get_occasions gives what and when
   * only, and never reads gift ideas or wishlists. Use with shared.
   */
  occasionDatesOnly?: boolean;
  /**
   * Whether a tool may download this picture link (save_recipe's photo_url).
   * The Assistant allows only links a person sent or a page it read listed,
   * so a link the model made up can't carry household details out. Without
   * it, no picture is downloaded.
   */
  mayFetchPhoto?: (url: string) => boolean;
}

export function ok(body: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(body) }] };
}

export function fail(message: string): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify({ error: message }) }], isError: true };
}

/** A tool error for something that was thrown; says so when its outcome is unknown. */
export function failWith(err: unknown, otherwise: string): ToolResult {
  const said = err && typeof err === "object" ? (err as { message?: unknown }).message : null;
  return { ...fail(typeof said === "string" && said ? said : otherwise), ...(outcomeUnknown(err) ? { unsure: true } : {}) };
}

export const NO_GROUP = "No household group";

/** Drops empty fields so a row reads short. */
export function compact<T extends Row>(row: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(row).filter(([, v]) => v != null && v !== "" && !(Array.isArray(v) && v.length === 0)),
  ) as Partial<T>;
}

/** Only the given fields of a row, leaving out empty ones. */
export function basic<T extends object>(row: T, keys: readonly (keyof T)[]): Partial<T> {
  return Object.fromEntries(keys.filter((k) => row[k] != null).map((k) => [k, row[k]])) as Partial<T>;
}

export const ISO_DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD")
  // 30 February would only fail in the database, after the call wrote other rows.
  .refine((v) => addDaysISO(v, 0) === v, "That day does not exist");

// Read tools answer with the fields everyday questions need unless the agent
// asks for the full row: a household's whole list in every column runs to
// tens of thousands of characters. Basic keeps the id so the agent can still
// edit, and leaves out empty fields.
export const DETAIL = z
  .enum(["basic", "full"])
  .optional()
  .describe(
    "basic (default) answers everyday questions; a field missing from a basic row is empty. full adds bookkeeping fields (reminders, recipe links, price history, timestamps).",
  );

/**
 * Some clients send a list as text: '["a","b"]' or "a, b". Read it as the
 * list, so the schema still says array and the call still validates.
 */
export function listFromText(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const text = value.trim();
  if (text.startsWith("[")) {
    try {
      return JSON.parse(text);
    } catch {
      return value;
    }
  }
  return text ? text.split(",").map((x) => x.trim()).filter(Boolean) : [];
}

// Who a tool is about. A field built from PERSON, USER_IDS or PEOPLE takes
// each member by name (any case) or user id: the registrar turns names into
// ids with core's findMember before the handler runs, so every tool that
// takes a person reads names the same way (the Assistant is told to use
// names, never ids). people-fields.test.ts fails a person field built some
// other way.
const PERSON_FIELDS = new WeakSet<z.ZodType>();
function personField<T extends z.ZodType>(schema: T): T {
  PERSON_FIELDS.add(schema);
  return schema;
}

/** True when a tool input field takes household members (through optional, nullable and default). */
export function isPersonField(schema: z.ZodType): boolean {
  let at: z.ZodType | undefined = schema;
  while (at) {
    if (PERSON_FIELDS.has(at)) return true;
    const inner: z.ZodType | undefined = (at as unknown as { _zod: { def: { innerType?: z.ZodType } } })._zod.def.innerType;
    at = inner;
  }
  return false;
}

/** One household member, by name (any case) or user id. */
export const PERSON = personField(z.string().min(1).max(120).describe("A household member: their name (any case) or user id."));

/** Household members by name or user id, as a list or as text that holds one. */
export const USER_IDS = personField(
  z.preprocess(listFromText, z.array(z.string()).max(20)).describe("Household members, by name or user id, as a list."),
);

/** Everyone a to-do or event is for. */
export const PEOPLE = personField(
  z
    .preprocess(listFromText, z.array(z.string()).max(20).nullable())
    .optional()
    .describe("Everyone it is for, as household members' names or user ids, first = the main person. [] or null = anyone."),
);

/** Members' first names by user id, with every member id in it even when a name can't be read. */
async function memberDirectory(admin: Admin, db: ToolData, groupId: string): Promise<Map<string, string>> {
  const [named, ids] = await Promise.all([names(admin, groupId), db.memberIds().catch(() => [] as string[])]);
  const all = new Map(named);
  for (const id of ids) if (!all.has(id)) all.set(id, "");
  return all;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Turns the names in a tool's person fields into member ids. A user id passes
 * as it is (the handler still checks it is a member); a name no member has is
 * an error that lists the members.
 */
export async function resolvePeopleArgs(
  args: Record<string, unknown>,
  keys: readonly string[],
  members: () => Promise<ReadonlyMap<string, string>>,
  me: string,
): Promise<{ args: Record<string, unknown> } | { error: string }> {
  let names: ReadonlyMap<string, string> | null = null;
  const one = async (value: string): Promise<{ id: string } | { error: string }> => {
    if (UUID.test(value.trim())) return { id: value.trim() };
    names ??= await members();
    return findMember(names, value, me);
  };
  const out = { ...args };
  for (const key of keys) {
    const value = out[key];
    if (typeof value === "string") {
      const found = await one(value);
      if ("error" in found) return found;
      out[key] = found.id;
    } else if (Array.isArray(value)) {
      const ids: string[] = [];
      for (const v of value) {
        if (typeof v !== "string") return { error: `${key} lists household members by name or user id` };
        const found = await one(v);
        if ("error" in found) return found;
        if (!ids.includes(found.id)) ids.push(found.id);
      }
      out[key] = ids;
    }
  }
  return { args: out };
}

/** True when a list names someone outside the household. */
export async function notAllMembers(db: ToolData, ids: readonly string[] | null | undefined): Promise<boolean> {
  if (!ids || ids.length === 0) return false;
  const members = new Set(await db.memberIds());
  return [...new Set(ids)].some((id) => !members.has(id));
}

/** The person's today, in their time zone. */
export async function personToday(admin: Admin, userId: string): Promise<string> {
  return todayIn(await personTimeZone(admin, userId).catch(() => DEFAULT_TIME_ZONE));
}

/** Member names by user id; empty when they can't be read. */
export async function names(admin: Admin, groupId: string): Promise<Map<string, string>> {
  return memberNames(admin, groupId).catch(() => new Map<string, string>());
}

/** "you", a member's name, or "someone". */
export function who(id: string | null | undefined, userId: string, members: Map<string, string>): string | null {
  if (!id) return null;
  return id === userId ? "you" : (members.get(id) ?? "someone");
}

/**
 * Collects one tile's tools. Gives back `db` (household data under the
 * privacy rules) and `groupId` for the handlers. With no household a tool
 * answers `empty` (null: the NO_GROUP error) and its handler never runs, so
 * inside a handler `groupId` and `db` are always this household's.
 */
export function toolRegistrar(ctx: HouseholdToolContext) {
  const tools: HouseholdTool[] = [];
  const groupId = ctx.groupId ?? "";
  const db = toolData(ctx.admin, { userId: ctx.userId, groupId, shared: ctx.shared ?? false });

  function tool<S extends z.ZodRawShape, U extends z.ZodRawShape = z.ZodRawShape>(
    name: string,
    config: { description: string; inputSchema?: S; undo?: { inputSchema: U; handler: (args: z.infer<z.ZodObject<U>>) => Promise<ToolResult> } },
    handler: (args: z.infer<z.ZodObject<S>>) => Promise<ToolResult>,
    empty: unknown = [],
  ) {
    const { undo } = config;
    const people = Object.entries(config.inputSchema ?? {})
      .filter(([, schema]) => isPersonField(schema as z.ZodType))
      .map(([key]) => key);
    tools.push({
      name,
      description: config.description,
      inputSchema: config.inputSchema,
      handler: (async (args: z.infer<z.ZodObject<S>>) => {
        if (!ctx.groupId) return empty === null ? fail(NO_GROUP) : ok(empty);
        try {
          if (people.length) {
            const found = await resolvePeopleArgs(args ?? {}, people, () => memberDirectory(ctx.admin, db, groupId), ctx.userId);
            if ("error" in found) return fail(found.error);
            args = found.args as typeof args;
          }
          return await handler(args);
        } catch (err) {
          return failWith(err, "Something went wrong");
        }
      }) as HouseholdTool["handler"],
      ...(undo && {
        undo: {
          inputSchema: undo.inputSchema,
          handler: (args) => (ctx.groupId ? undo.handler(args).catch((err: unknown) => fail(err instanceof Error ? err.message : "Something went wrong")) : Promise.resolve(fail(NO_GROUP))),
        },
      }),
    });
  }

  return { tools, tool, db, groupId };
}

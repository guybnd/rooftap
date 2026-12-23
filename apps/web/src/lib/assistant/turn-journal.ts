import type { SupabaseClient } from "@supabase/supabase-js";
import { changesFromRun, deterministicId, reportError, type AssistantChange, type AssistantScope } from "@homeup/core";
import type { ChangeJournal } from "./engine";
import { stoppedReply, type TurnCall } from "./stopped-turn";

// One message, one turn. A person whose answer never came sends the message
// again, and a change the first try made must not be made twice. So the
// person's stored message carries its turn while it runs: the changes are
// written there before they are made, and their results after. The reply's id
// comes from the message's, so a message can only ever get one.
//
// Sent again (same id, or with no id the same words while the first try is unanswered),
// a message gets the reply it already has, or waits for the turn still
// running. If the server was cut off it gets what that turn is known to have
// done. It only runs again when nothing was changed.

/** Longer than a turn can live: the routes that run one stop at 60 s. */
const TURN_LIFE_MS = 65_000;
const LOOK_AGAIN_MS = 1_000;
/** The same words this long after a lost turn are a new ask, not a second try. */
const SAME_ASK_MS = 15 * 60_000;

/** A running or stopped turn, on its message's `proposal`. Gone once the reply is stored. */
export interface TurnRecord {
  state: "running" | "failed";
  started: string;
  calls: TurnCall[];
}

export interface TurnMessage {
  id: string;
  conversation_id: string;
  group_id: string;
  user_id: string | null;
  role: string;
  content: string;
  channel: string;
  created_at: string;
  photos?: string[] | null;
  proposal: { turn?: TurnRecord } | null;
}

/** Another request already runs this message. */
export class TurnTakenError extends Error {}

export const newTurn = (): TurnRecord => ({ state: "running", started: new Date().toISOString(), calls: [] });

export const replyIdFor = (messageId: string) => deterministicId(`assistant-reply:${messageId}`);

const TAKEN = "23505"; // unique_violation: the message's id is in use

export type Claim = { data: unknown; error: { message: string; code?: string } | null };

/** Throws unless this request owns the message's turn. */
function checkClaim({ data, error }: Claim): void {
  if (error?.code === TAKEN || (!error && !data)) throw new TurnTakenError("Rooftap is already on this message.");
  if (error) throw new Error(error.message);
}

export function isTaken(claim: Claim): boolean {
  return claim.error?.code === TAKEN || (!claim.error && !claim.data);
}

/** Takes over a message whose turn stopped without changing anything. Comes back empty when another request was first. */
export function claimAgain<T extends TurnMessage>(admin: SupabaseClient, message: T, turn: TurnRecord): PromiseLike<Claim> {
  const mine = admin.from("assistant_messages").update({ proposal: { turn } }).eq("id", message.id);
  const last = message.proposal?.turn;
  return (last ? mine.eq("proposal->turn->>started", last.started) : mine.is("proposal", null)).select("*").maybeSingle();
}

/** The engine's journal for a message, kept on its row. `claim` is the write that made the message this request's. */
export function changeJournal(admin: SupabaseClient, messageId: string, turn: TurnRecord, claim: PromiseLike<Claim>): ChangeJournal {
  let kept: Promise<unknown> = Promise.resolve();
  const save = async () => {
    const { error } = await admin.from("assistant_messages").update({ proposal: { turn } }).eq("id", messageId);
    if (error) throw new Error(error.message);
  };
  return {
    begin: async (calls) => {
      checkClaim(await claim);
      turn.calls.push(...calls);
      await save();
    },
    // One after another, and not waited for: the next change doesn't need it.
    ended: () => {
      kept = kept.then(save).catch((e) => reportError("[assistant] turn journal failed", e));
    },
    settled: async () => void (await kept),
  };
}

/** Marks a turn that changed nothing as over, so sending the message again runs it at once. */
export async function markTurnFailed(admin: SupabaseClient, messageId: string, turn: TurnRecord): Promise<void> {
  await admin.from("assistant_messages").update({ proposal: { turn: { ...turn, state: "failed", calls: [] } } }).eq("id", messageId);
}

/** Changes one reply keeps, each with its row and Undo. One tidy call can make 30 (documents-tools.ts). */
export const CHANGES_KEPT = 120;

/** What these calls changed, for the reply's card. */
export function changesOf(calls: readonly TurnCall[]): AssistantChange[] {
  return calls.filter((c) => c.ok).flatMap((c) => changesFromRun(c.tool, c.module as AssistantScope, c.args, c.result)).slice(0, CHANGES_KEPT);
}

async function readReply(admin: SupabaseClient, message: TurnMessage): Promise<unknown> {
  const { data } = await admin
    .from("assistant_messages")
    .select("*")
    .eq("id", replyIdFor(message.id))
    .eq("conversation_id", message.conversation_id)
    .maybeSingle();
  return data ?? null;
}

const isLost = (turn: TurnRecord, now: number) => turn.state === "running" && now - Date.parse(turn.started) > TURN_LIFE_MS;

/** Stores the reply a cut-off turn never got to write: what it did. Null when it had changed nothing. */
async function closeLostTurn(admin: SupabaseClient, message: TurnMessage): Promise<unknown> {
  const calls = message.proposal?.turn?.calls ?? [];
  const content = stoppedReply(calls, "lost");
  if (!content) return null;
  const changes = changesOf(calls);
  const { data } = await admin
    .from("assistant_messages")
    .insert({
      id: replyIdFor(message.id),
      created_at: new Date(Date.parse(message.created_at) + 1).toISOString(),
      conversation_id: message.conversation_id,
      group_id: message.group_id,
      user_id: message.user_id,
      role: "assistant",
      content,
      proposal: changes.length ? { items: [], changes } : null,
      channel: message.channel,
    })
    .select("*")
    .single();
  // Refused when another request closed it first: that reply is as good.
  const reply = data ?? (await readReply(admin, message));
  if (reply) await admin.from("assistant_messages").update({ proposal: null }).eq("id", message.id);
  return reply;
}

export type Settled<Row> = { reply: Row } | { again: Row } | { busy: true };

/** How a message sent before ended: its reply, waited for until `until`, or "again" when it is safe to run once more. */
export async function settleTurn<Row extends TurnMessage>(admin: SupabaseClient, sent: Row, until: number): Promise<Settled<Row>> {
  let message = sent;
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const reply = await readReply(admin, message);
    if (reply) return { reply: reply as Row };
    const turn = message.proposal?.turn;
    if (!turn || turn.state === "failed") return { again: message };
    if (isLost(turn, Date.now())) {
      // eslint-disable-next-line no-await-in-loop
      const closed = await closeLostTurn(admin, message);
      return closed ? { reply: closed as Row } : { again: message };
    }
    if (Date.now() + LOOK_AGAIN_MS > until) return { busy: true };
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS));
    // eslint-disable-next-line no-await-in-loop
    const { data } = await admin.from("assistant_messages").select("*").eq("id", message.id).maybeSingle();
    if (!data) return { busy: true };
    message = data as Row;
  }
}

/**
 * Closes the lost turns among a chat's messages and hands back the replies
 * they get, so the next turn knows what they did.
 */
export async function closeLostTurns<Row extends TurnMessage>(admin: SupabaseClient, rows: readonly Row[]): Promise<Map<string, Row>> {
  const replies = new Map<string, Row>();
  const lost = rows.filter((r) => r.proposal?.turn?.calls.length && isLost(r.proposal.turn, Date.now()));
  await Promise.all(
    lost.map(async (r) => {
      const reply = await closeLostTurn(admin, r);
      if (reply) replies.set(r.id, reply as Row);
    })
  );
  return replies;
}

/** The person's earlier message that says the same and was never answered: sent again by an app that keeps no id. */
export function unansweredTwin<Row extends TurnMessage>(rows: readonly Row[], ask: { userId: string; text: string; photos: readonly string[] }): Row | null {
  return (
    rows.findLast((r) => {
      const turn = r.proposal?.turn;
      if (!turn || r.role !== "user" || r.user_id !== ask.userId || r.content !== ask.text) return false;
      if ((r.photos ?? []).join() !== ask.photos.join() || Date.now() - Date.parse(turn.started) > SAME_ASK_MS) return false;
      return turn.state === "running" && (turn.calls.length > 0 || !isLost(turn, Date.now()));
    }) ?? null
  );
}

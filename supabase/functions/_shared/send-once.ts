// A timed push goes to each person once, and again only to someone it did not
// reach. Every timed notify function writes a push down before it sends it, so
// two runs never send twice, and takes the note back for the people a failure
// kept it from (`missed` in sendToUsers), so a later run tries only them.
// To-do and event reminders do the same for a whole morning
// (morning-reminders.ts).
// No Deno imports, so core's tests can run it.

/** The service client, as far as this file needs it. */
interface Admin {
  // deno-lint-ignore no-explicit-any
  from(table: string): any;
}

/** What sendToUsers answers. */
export interface Delivery {
  sent: number;
  pruned: number;
  /** The people a device of theirs got it. */
  reached: string[];
  /** The people who got nothing because a send failed. */
  missed: string[];
}

/** sendToUsers for `to`. It throws only before it sends anything, so a throw means that it reached nobody. */
export async function deliverTo(what: string, to: readonly string[], send: () => Promise<Delivery>): Promise<Delivery> {
  try {
    return await send();
  } catch (err) {
    console.error(`${what} failed`, err);
    return { sent: 0, pruned: 0, reached: [], missed: [...to] };
  }
}

/** Where one kind of push writes down whom it is for. */
export interface PushNote {
  /** What the logs call it. */
  what: string;
  /** Writes the push down and gives the ones of `to` this run may send to. */
  claim(admin: Admin, to: readonly string[]): Promise<string[]>;
  /** Takes the note back for these people. */
  release(admin: Admin, missed: readonly string[]): Promise<void>;
}

/** Sends to the ones of `to` who did not get this push yet, and leaves the ones it missed for a later run. */
export async function sendOnce(
  admin: Admin,
  note: PushNote,
  to: readonly string[],
  send: (to: string[]) => Promise<Delivery>,
): Promise<Delivery & { claimed: number }> {
  const claimed = to.length ? await note.claim(admin, to) : [];
  if (claimed.length === 0) return { sent: 0, pruned: 0, reached: [], missed: [], claimed: 0 };
  const result = await deliverTo(note.what, claimed, () => send(claimed));
  if (result.missed.length) await note.release(admin, result.missed);
  return { ...result, claimed: claimed.length };
}

/** One night's bins (bin_night_pushes: a row per household and collection, with the people still owed the push). */
export function binNightNote(groupId: string, collection: string, now: Date): PushNote {
  const table = "bin_night_pushes";
  return {
    what: "bin night",
    async claim(admin, to) {
      const { data: first, error } = await admin
        .from(table)
        .upsert({ group_id: groupId, collection_date: collection, sent_at: now.toISOString() }, { onConflict: "group_id,collection_date", ignoreDuplicates: true })
        .select("group_id");
      if (error) throw error;
      if (first?.length) return [...to];
      const { data: row, error: readError } = await admin.from(table).select("missed").eq("group_id", groupId).eq("collection_date", collection).maybeSingle();
      if (readError) throw readError;
      const missed: string[] = row?.missed ?? [];
      if (missed.length === 0) return [];
      // Only the run that empties the list may send to them.
      const { data: taken, error: takeError } = await admin
        .from(table)
        .update({ missed: [] })
        .eq("group_id", groupId)
        .eq("collection_date", collection)
        .eq("missed", `{${missed.join(",")}}`)
        .select("group_id");
      if (takeError) throw takeError;
      return taken?.length ? to.filter((id) => missed.includes(id)) : [];
    },
    async release(admin, missed) {
      const { error } = await admin.from(table).update({ missed }).eq("group_id", groupId).eq("collection_date", collection);
      if (error) console.error("releasing bin night failed", error.message);
    },
  };
}

/** How long after a run the next "time to leave" run starts (notify-leave-time's cron job). */
const LEAVE_RUN_MS = 5 * 60_000;

/**
 * "Time to leave" for one start time of an event (event_leave_notices: a row
 * per person). A missed one is tried again only while the next run still comes
 * before `leaveBy`: after that, "Leave by 6:40pm" helps nobody.
 */
export function leaveNote(eventId: string, startsAt: string, leaveBy: Date, now: Date): PushNote {
  const table = "event_leave_notices";
  return {
    what: "time to leave",
    async claim(admin, to) {
      const sent_at = now.toISOString();
      const { data: first, error } = await admin
        .from(table)
        .upsert(to.map((user_id) => ({ event_id: eventId, user_id, starts_at: startsAt, sent_at })), { onConflict: "event_id,user_id", ignoreDuplicates: true })
        .select("user_id");
      if (error) throw error;
      if (first?.length === to.length) return [...to];
      // A note for another start time: the event moved, so they hear it again.
      const { data: moved, error: movedError } = await admin
        .from(table)
        .update({ starts_at: startsAt, sent_at })
        .eq("event_id", eventId)
        .in("user_id", [...to])
        .neq("starts_at", startsAt)
        .select("user_id");
      if (movedError) throw movedError;
      return [...(first ?? []), ...(moved ?? [])].map((r: { user_id: string }) => r.user_id);
    },
    async release(admin, missed) {
      if (now.getTime() + LEAVE_RUN_MS > leaveBy.getTime()) return;
      const { error } = await admin.from(table).delete().eq("event_id", eventId).eq("starts_at", startsAt).in("user_id", missed);
      if (error) console.error("releasing time to leave failed", error.message);
    },
  };
}

/** sent_at of a morning summary that did not arrive: the row stays, so the next run knows it is a second try. */
const NOT_SENT = new Date(0).toISOString();

/** One person's morning summary (morning_summary_pushes). `retry` is true when an earlier run could not deliver it. */
export function summaryNote(userId: string, date: string, now: Date): PushNote & { retry: boolean } {
  const table = "morning_summary_pushes";
  const note = {
    what: "morning summary",
    retry: false,
    async claim(admin: Admin) {
      const sent_at = now.toISOString();
      const { data: first, error } = await admin
        .from(table)
        .upsert({ user_id: userId, local_date: date, sent_at }, { onConflict: "user_id,local_date", ignoreDuplicates: true })
        .select("user_id");
      if (error) throw error;
      if (first?.length) return [userId];
      const { data: again, error: againError } = await admin
        .from(table)
        .update({ sent_at })
        .eq("user_id", userId)
        .eq("local_date", date)
        .eq("sent_at", NOT_SENT)
        .select("user_id");
      if (againError) throw againError;
      note.retry = !!again?.length;
      return note.retry ? [userId] : [];
    },
    async release(admin: Admin) {
      const { error } = await admin.from(table).update({ sent_at: NOT_SENT }).eq("user_id", userId).eq("local_date", date);
      if (error) console.error("releasing a morning summary failed", error.message);
    },
  };
  return note;
}

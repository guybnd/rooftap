// HOUP-876: the pushes a new comment sends. Shared by notify-task-comment
// (to-do comments) and notify-comment (cost line and setup item comments).
// Loads the rows; the decisions are notify-plans.ts (mentionPush,
// taskCommentPush), tested in core.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.111.0";
import { sendToUsers } from "./send-push.ts";
import { createModuleLookup } from "./modules.ts";
import {
  COMMENT_TABLES,
  mentionPush,
  pushFirstName,
  taskCommentPush,
  type CommentItem,
  type PushTask,
} from "./notify-plans.ts";

export interface CommentRecord {
  id: string;
  user_id: string;
  content: string;
  mentions?: string[] | null;
  [fk: string]: unknown;
}

/** The comment kind for a table name from the trigger, or null for anything else. */
export function commentKind(table: unknown): CommentItem["kind"] | null {
  for (const [kind, t] of Object.entries(COMMENT_TABLES)) if (t.table === table) return kind as CommentItem["kind"];
  return null;
}

async function loadItem(
  admin: SupabaseClient,
  kind: CommentItem["kind"],
  id: string,
): Promise<{ item: CommentItem; groupId: string; task?: PushTask } | null> {
  if (kind === "task") {
    const { data } = await admin
      .from("household_tasks")
      .select("id, group_id, template_key, title, assigned_to, assignees, private")
      .eq("id", id)
      .maybeSingle();
    if (!data) return null;
    return {
      item: { kind, id: data.id, title: data.title, private: data.private, owner: data.assigned_to, template_key: data.template_key },
      groupId: data.group_id,
      task: data as PushTask,
    };
  }
  if (kind === "setup") {
    const { data } = await admin
      .from("setup_items")
      .select("id, group_id, name, private, assigned_to")
      .eq("id", id)
      .maybeSingle();
    if (!data) return null;
    return { item: { kind, id: data.id, title: data.name, private: data.private, owner: data.assigned_to }, groupId: data.group_id };
  }
  if (kind === "policy") {
    const { data } = await admin
      .from("insurance_policies")
      .select("id, group_id, title, private, created_by")
      .eq("id", id)
      .maybeSingle();
    if (!data) return null;
    return { item: { kind, id: data.id, title: data.title, private: data.private, owner: data.created_by }, groupId: data.group_id };
  }
  const { data } = await admin.from("cost_items").select("id, group_id, name").eq("id", id).maybeSingle();
  if (!data) return null;
  return { item: { kind, id: data.id, title: data.name }, groupId: data.group_id };
}

/**
 * Send the tag push to the people a comment tags, and (to-dos only) the plain
 * "New comment" push to everyone else on the to-do. Returns how many went out.
 */
export async function sendCommentPushes(
  admin: SupabaseClient,
  kind: CommentItem["kind"],
  record: CommentRecord,
): Promise<{ sent: number; pruned: number }> {
  const fk = COMMENT_TABLES[kind].fkColumn;
  const itemId = record[fk];
  if (typeof itemId !== "string") return { sent: 0, pruned: 0 };
  const loaded = await loadItem(admin, kind, itemId);
  if (!loaded) return { sent: 0, pruned: 0 };
  const enabled = await createModuleLookup(admin)(loaded.groupId);

  let sent = 0;
  let pruned = 0;
  let tagged: string[] = [];
  if ((record.mentions ?? []).length > 0) {
    const [{ data: members }, { data: profiles }] = await Promise.all([
      admin.from("group_members").select("user_id").eq("group_id", loaded.groupId),
      admin.rpc("get_member_profiles", { member_ids: [record.user_id] }),
    ]);
    const author = ((profiles ?? []) as { id: string; display_name: string | null; email: string | null }[])
      .find((p) => p.id === record.user_id);
    const plan = mentionPush(
      loaded.item,
      record,
      pushFirstName(author),
      (members ?? []).map((m) => m.user_id as string),
      enabled,
    );
    if (plan) {
      tagged = plan.to;
      const r = await sendToUsers(admin, loaded.groupId, plan.to, plan.payload);
      sent += r.sent;
      pruned += r.pruned;
    }
  }

  if (kind === "task" && loaded.task) {
    // Prior commenters on this to-do, so a back-and-forth reaches everyone in it.
    const { data: commenters } = await admin
      .from("household_task_comments")
      .select("user_id")
      .eq("household_task_id", itemId);
    const plan = taskCommentPush(
      loaded.task,
      record,
      (commenters ?? []).map((c) => c.user_id as string | null),
      enabled,
      tagged,
    );
    if (plan) {
      const r = await sendToUsers(admin, loaded.groupId, plan.to, plan.payload);
      sent += r.sent;
      pruned += r.pruned;
    }
  }
  return { sent, pruned };
}

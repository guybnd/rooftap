// HOUP-876 (pick page push=C): a Reply button on a tag push. "Ava tagged you"
// carries the comment table, the item and who to tag back (data.reply, from
// supabase/functions/_shared/notify-plans.ts mentionPush), and its category
// draws a Reply button with a text box. Sending posts the text as a comment
// on the item that tags Ava, without opening the app.
//
// Like the snooze buttons, a tap reaches JS either through the response
// listener (app running) or the background task (app closed); both can fire
// for one tap, so each notification is answered once (a kept mark per id).
// All JS: expo-notifications already draws text-input actions, so this needs
// no new native code. A phone without the category simply shows no button.
import { Notifications } from '@/lib/platform/notifications';
import { SQLiteStorage } from 'expo-sqlite/kv-store';
import { authGateway, COMMENT_REPLY_ACTION, COMMENT_REPLY_CATEGORY, commentReplyFromData, postEntityComment, replyText } from '@homeup/core';
import { getStoredServer } from './server-config';
import { getSupabaseClient } from './supabase-client';

const REPLIED_PREFIX = 'rooftap.replied:';
const storage = new SQLiteStorage('HomeUp.db');

export async function registerCommentReplyCategory(): Promise<void> {
  await Notifications.setNotificationCategoryAsync(COMMENT_REPLY_CATEGORY, [
    {
      identifier: COMMENT_REPLY_ACTION,
      buttonTitle: 'Reply',
      textInput: { submitButtonTitle: 'Send', placeholder: 'Reply' },
      options: { opensAppToForeground: false },
    },
  ]).catch(() => {
    // No button this time; the next launch tries again.
  });
}

function claim(id: string): boolean {
  try {
    if (storage.getItemSync(REPLIED_PREFIX + id)) return false;
    storage.setItemSync(REPLIED_PREFIX + id, '1');
  } catch {
    // Without the store, answer anyway: a rare double post beats a lost reply.
  }
  return true;
}

/**
 * Post the reply a Reply button sent. Returns true when the response was a
 * reply, so the caller doesn't also open the notification's link.
 */
export async function handleCommentReply(response: Notifications.NotificationResponse): Promise<boolean> {
  if (response.actionIdentifier !== COMMENT_REPLY_ACTION) return false;
  const { request } = response.notification;
  const reply = commentReplyFromData(request.content.data);
  const text = reply ? replyText(reply, response.userText) : null;
  if (!reply || !text || !claim(request.identifier)) return true;

  try {
    const server = await getStoredServer();
    if (!server) throw new Error('no server');
    const supabase = getSupabaseClient(server.config);
    const { data } = await authGateway.getSession(supabase);
    const me = data.session?.user.id;
    if (!me) throw new Error('signed out');
    await postEntityComment(
      supabase,
      { table: reply.table, fkColumn: reply.fkColumn, entityId: reply.itemId },
      me,
      text,
      [reply.to]
    );
  } catch {
    // Not sent (offline, signed out): free the push so Reply works again, and
    // say so, rather than lose the reply quietly.
    release(request.identifier);
    await Notifications.dismissNotificationAsync(request.identifier).catch(() => {});
    await Notifications.scheduleNotificationAsync({
      content: { title: 'Reply not sent', body: `Open Rooftap to reply to ${reply.toName}.` },
      trigger: null,
    }).catch(() => {});
    return true;
  }
  await Notifications.dismissNotificationAsync(request.identifier).catch(() => {});
  return true;
}

function release(id: string): void {
  try {
    storage.removeItemSync(REPLIED_PREFIX + id);
  } catch {
    // Nothing to free.
  }
}

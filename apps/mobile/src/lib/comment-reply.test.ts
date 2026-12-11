// HOUP-876: Reply on a tag push posts "@Ava <text>" tagging Ava, once per notification.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const kv = new Map<string, string>();
const notifications = {
  setNotificationCategoryAsync: vi.fn(async (_id: string, _actions: unknown[]) => null),
  dismissNotificationAsync: vi.fn(async () => {}),
};
const insert = vi.fn();
const fakeSupabase = {
  auth: { getSession: vi.fn(async () => ({ data: { session: { user: { id: 'noa' } } } })) },
  from: vi.fn(() => ({
    insert: (row: unknown) => {
      insert(row);
      return { select: () => ({ single: async () => ({ data: { id: 'c2' }, error: null }) }) };
    },
  })),
};

vi.mock('expo-notifications', () => notifications);
vi.mock('expo-sqlite/kv-store', () => ({
  SQLiteStorage: class {
    getItemSync(k: string) {
      return kv.get(k) ?? null;
    }
    setItemSync(k: string, v: string) {
      kv.set(k, v);
    }
  },
}));
vi.mock('./server-config', () => ({ getStoredServer: async () => ({ config: { supabaseUrl: 'u', supabaseAnonKey: 'k' } }) }));
vi.mock('./supabase-client', () => ({ getSupabaseClient: () => fakeSupabase }));

const { handleCommentReply, registerCommentReplyCategory } = await import('./comment-reply');

function response(actionIdentifier: string, userText?: string, id = 'n1') {
  return {
    actionIdentifier,
    userText,
    notification: {
      request: {
        identifier: id,
        content: {
          data: {
            url: '/tasks?focus=t1&comment=c1',
            reply: { table: 'household_task_comments', fkColumn: 'household_task_id', itemId: 't1', to: 'ava', toName: 'Ava' },
          },
        },
      },
    },
  } as never;
}

beforeEach(() => {
  kv.clear();
  insert.mockClear();
});

describe('Reply on a tag push', () => {
  it('registers a Reply button with a text box that keeps the app closed', async () => {
    await registerCommentReplyCategory();
    const [id, actions] = notifications.setNotificationCategoryAsync.mock.calls[0];
    expect(id).toBe('comment-reply');
    expect(actions).toEqual([
      expect.objectContaining({ identifier: 'comment-reply', buttonTitle: 'Reply', textInput: expect.any(Object), options: { opensAppToForeground: false } }),
    ]);
  });

  it('posts the reply on the item, tagging the writer back, once', async () => {
    expect(await handleCommentReply(response('comment-reply', 'Sure, I am home'))).toBe(true);
    expect(await handleCommentReply(response('comment-reply', 'Sure, I am home'))).toBe(true);
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith({ household_task_id: 't1', user_id: 'noa', content: '@Ava Sure, I am home', mentions: ['ava'] });
  });

  it('leaves a normal tap and an empty reply alone', async () => {
    expect(await handleCommentReply(response('expo.modules.notifications.actions.DEFAULT'))).toBe(false);
    expect(await handleCommentReply(response('comment-reply', '  ', 'n2'))).toBe(true);
    expect(insert).not.toHaveBeenCalled();
  });
});

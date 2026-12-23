import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { householdReaders } from '../../../../supabase/functions/_shared/push-readers';

const rows = [
  { group_id: 'home', user_id: 'ava' },
  { group_id: 'home', user_id: 'noa' },
  { group_id: 'other', user_id: 'eve' },
];
const admin = {
  from: () => ({
    select: () => ({
      eq: (_: string, group: string) => ({
        in: async (_c: string, ids: string[]) => ({ data: rows.filter((r) => r.group_id === group && ids.includes(r.user_id)), error: null }),
      }),
    }),
  }),
};

describe('who a push may reach', () => {
  it('leaves out someone who left, someone from another household and repeats', async () => {
    expect(await householdReaders(admin, 'home', ['noa', 'left', 'eve', null, 'noa', 'ava'])).toEqual(['noa', 'ava']);
  });

  it('asks nothing for an empty list', async () => {
    expect(await householdReaders(admin, 'home', [null])).toEqual([]);
  });

  // sendToUsers is the only way out: nothing else may look up where to send.
  it('no notify function reads the push addresses itself', () => {
    const root = path.resolve(__dirname, '../../../..');
    const out = execFileSync('git', ['grep', '-lE', 'fetchSubscriptionsForUsers|fetchDeviceTokensForUsers|sendExpoPush|sendWebPush', '--', 'supabase/functions/*.ts'], { cwd: root, encoding: 'utf8' });
    expect(out.trim().split('\n')).toEqual(['supabase/functions/_shared/send-push.ts']);
  });

  // A failed send is tried again for that person only (HOUP-1185).
  it('every function a timer runs has sendOnce or sendMorning around each send', () => {
    const root = path.resolve(__dirname, '../../../..');
    const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'supabase/functions/*/index.ts'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
    // These answer one change in the database, which calls them once.
    const onAChange = ['notify-comment', 'notify-task-assigned', 'notify-task-comment'];
    const calls = (f: string, call: RegExp) => readFileSync(path.join(root, f), 'utf8').match(call)?.length ?? 0;
    const senders = files.filter((f) => !onAChange.some((name) => f.includes(`/${name}/`)) && calls(f, /\bsendToUsers\(/g) > 0);
    expect(senders.length).toBeGreaterThan(3);
    expect(senders.filter((f) => calls(f, /\bsendToUsers\(/g) !== calls(f, /\b(sendOnce|sendMorning)\(/g))).toEqual([]);
  });
});

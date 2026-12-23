import { execFileSync } from 'node:child_process';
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
});

// A timed push reaches each person once, and again only the one a failure kept
// it from (HOUP-1185): the rules of supabase/functions/_shared/send-once.ts.
// What each kind writes in the database is send-once.contract.test.ts (web), and
// push-readers.test.ts (web) keeps every timed function on it.
import { afterEach, expect, it, vi } from 'vitest';
import { sendOnce, type Delivery, type PushNote } from '../../../supabase/functions/_shared/send-once';

afterEach(() => vi.restoreAllMocks());

const admin = { from: () => undefined };

/** Whom the push is written down for, in memory. */
function note(): PushNote {
  const done = new Set<string>();
  return {
    what: 'a push',
    claim: async (_admin, to) => to.filter((id) => !done.has(id) && done.add(id)),
    release: async (_admin, missed) => missed.forEach((id) => done.delete(id)),
  };
}

/** Sends that fail for `down`. */
const sender = (got: string[], down: string[]) => async (to: string[]): Promise<Delivery> => {
  const missed = to.filter((id) => down.includes(id));
  const reached = to.filter((id) => !down.includes(id));
  got.push(...reached);
  return { sent: reached.length, pruned: 0, reached, missed };
};

it('one of two sends fails: the next run tries that person, and nobody hears it twice', async () => {
  const n = note();
  const got: string[] = [];
  await sendOnce(admin, n, ['ava', 'ben'], sender(got, ['ben']));
  expect(got).toEqual(['ava']);
  await sendOnce(admin, n, ['ava', 'ben'], sender(got, []));
  await sendOnce(admin, n, ['ava', 'ben'], sender(got, []));
  expect(got).toEqual(['ava', 'ben']);
});

it('a send that throws reached nobody, so everyone is tried again', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const n = note();
  const got: string[] = [];
  expect(await sendOnce(admin, n, ['ava', 'ben'], () => Promise.reject(new Error('down')))).toMatchObject({ missed: ['ava', 'ben'], claimed: 2 });
  await sendOnce(admin, n, ['ava', 'ben'], sender(got, []));
  expect(got).toEqual(['ava', 'ben']);
});

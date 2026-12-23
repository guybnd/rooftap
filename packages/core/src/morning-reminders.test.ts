// When to-do and event reminders go out, and that they go out once: the rules
// of supabase/functions/_shared/morning-reminders.ts.
import { describe, expect, it } from 'vitest';
import { claimMorning, morningReaders, reminderAt, reminderDay, sendMorning, type MorningPush } from '../../../supabase/functions/_shared/morning-reminders';

type Row = Record<string, unknown>;

/** The admin client's reads, and an insert that skips rows that are there, over plain rows. */
function fakeAdmin(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const list = (tables[table] ??= []);
      let rows = list;
      let removing = false;
      const query = {
        select: () => query,
        order: () => query,
        gt: () => query,
        limit: () => query,
        eq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), query),
        in: (k: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[k]))), query),
        upsert: (wanted: Row[], { onConflict }: { onConflict: string }) => {
          const key = (r: Row) => onConflict.split(',').map((k) => r[k]).join();
          rows = wanted.filter((r) => !list.some((o) => key(o) === key(r)));
          list.push(...rows);
          return query;
        },
        delete: () => ((removing = true), query),
        then: (resolve: (v: { data: Row[]; error: null }) => unknown) => {
          if (removing) tables[table] = list.filter((r) => !rows.includes(r));
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };
      return query;
    },
  };
}

/** Every 15 minutes from `from` to `to`, as pg_cron runs the job: who was sent to, when, for which day. */
async function runs(tables: Record<string, Row[]>, from: string, to: string, before?: (at: Date) => void) {
  const admin = fakeAdmin(tables);
  const sent: string[] = [];
  for (let t = Date.parse(from); t < Date.parse(to); t += 15 * 60_000) {
    const now = new Date(t);
    before?.(now);
    for (const [id, { today }] of await claimMorning(admin, 'tasks', await morningReaders(admin, 'tasks', now))) sent.push(`${id} ${now.toISOString().slice(0, 16)} ${today}`);
  }
  return sent;
}

const person = (user_id: string, timezone: string, over: Row = {}): Row => ({ user_id, timezone, morning_summary: true, morning_summary_at: '07:30', ...over });
const devices = (...ids: string[]) => ids.map((user_id) => ({ id: user_id, user_id }));

describe('when reminders go out', () => {
  it('is 8 am, or the morning summary time the person picked', () => {
    expect(reminderAt(null)).toBe('08:00');
    expect(reminderAt({ morning_summary: true, morning_summary_at: '07:30' })).toBe('08:00');
    expect(reminderAt({ morning_summary: true, morning_summary_at: '06:15' })).toBe('06:15');
    expect(reminderAt({ morning_summary: false, morning_summary_at: '06:15' })).toBe('08:00');
    // An evening summary doesn't make "due today" an evening push.
    expect(reminderAt({ morning_summary: true, morning_summary_at: '21:00' })).toBe('08:00');
  });

  it('sends late until noon, on the local date', () => {
    const at = (iso: string) => reminderDay(null, new Date(iso), 'Europe/Berlin');
    expect(at('2026-12-23T06:59:00Z')).toBeNull();
    expect(at('2026-12-23T07:00:00Z')).toBe('2026-12-23');
    expect(at('2026-12-23T10:59:00Z')).toBe('2026-12-23');
    expect(at('2026-12-23T11:00:00Z')).toBeNull();
  });
});

describe('who a run sends to', () => {
  it('gives each person one run a day, in their own morning', async () => {
    const tables = {
      push_subscriptions: devices('syd', 'ber'),
      device_push_tokens: devices('syd', 'la', 'new'),
      user_settings: [person('syd', 'Australia/Sydney'), person('ber', 'Europe/Berlin'), person('la', 'America/Los_Angeles', { morning_summary_at: '06:15' })],
    };
    expect(await runs(tables, '2026-12-23T00:00:00Z', '2026-12-24T00:00:00Z')).toEqual([
      // Sydney's morning was under way when the runs began.
      'syd 2026-12-23T00:00 2026-12-23',
      'new 2026-12-23T00:00 2026-12-23',
      'ber 2026-12-23T07:00 2026-12-23',
      'la 2026-12-23T14:15 2026-12-23',
      'syd 2026-12-23T21:00 2026-12-24',
      'new 2026-12-23T21:00 2026-12-24',
    ]);
  });

  it('sends once a day across a clock change', async () => {
    const days = async (from: string, to: string) =>
      (await runs({ device_push_tokens: devices('ber'), user_settings: [person('ber', 'Europe/Berlin')] }, from, to)).map((s) => s.slice(-10));
    expect(await days('2026-10-24T00:00:00Z', '2026-10-27T00:00:00Z')).toEqual(['2026-10-24', '2026-10-25', '2026-10-26']);
    expect(await days('2027-03-27T00:00:00Z', '2027-03-30T00:00:00Z')).toEqual(['2027-03-27', '2027-03-28', '2027-03-29']);
  });

  it('never repeats a day for someone who flies back over the date line', async () => {
    const me = person('me', 'Australia/Sydney');
    const sent = await runs({ device_push_tokens: devices('me'), user_settings: [me] }, '2026-12-23T12:00:00Z', '2026-12-26T00:00:00Z', (at) => {
      if (at >= new Date('2026-12-24T00:00:00Z')) me.timezone = 'America/Los_Angeles';
    });
    expect(sent.map((s) => s.slice(-10))).toEqual(['2026-12-24', '2026-12-25']);
  });

  it('counts the two kinds apart, and gives a person to one of two runs at once', async () => {
    const admin = fakeAdmin({ device_push_tokens: devices('syd'), user_settings: [person('syd', 'Australia/Sydney')] });
    const now = new Date('2026-12-23T21:30:00Z');
    const [a, b] = [await morningReaders(admin, 'tasks', now), await morningReaders(admin, 'tasks', now)];
    expect([...(await claimMorning(admin, 'tasks', a)).keys()]).toEqual(['syd']);
    expect((await claimMorning(admin, 'tasks', b)).size).toBe(0);
    expect([...(await morningReaders(admin, 'events', now)).keys()]).toEqual(['syd']);
  });
});

describe('a reminder that fails after the day is claimed', () => {
  const payload = { title: 'Task reminder', body: 'Bins', url: '/tasks', tag: 'due-1' };
  const everyone = ['ava', 'noa'];
  const push = (id: string, to = everyone): MorningPush => ({
    groupId: 'home',
    to,
    plans: (claimed) => to.filter((u) => claimed.has(u)).map((u) => ({ to: [u], payload: { ...payload, tag: id } })),
  });
  /** Three runs in one morning, where `fail` says which sends fail: who got what. */
  async function morning(pushes: MorningPush[], fail: (run: number, who: string, tag: string) => 'throws' | 'missed' | 'no device' | null) {
    const admin = fakeAdmin({ device_push_tokens: devices(...everyone), user_settings: everyone.map((id) => person(id, 'Australia/Sydney')) });
    const got: string[] = [];
    for (let run = 1; run <= 3; run++) {
      const waiting = await morningReaders(admin, 'tasks', new Date(Date.parse('2026-12-23T21:00:00Z') + run * 15 * 60_000));
      await sendMorning(admin, 'tasks', waiting, pushes, async (_, { to: [who], payload: { tag } }) => {
        const how = fail(run, who, tag);
        if (how === 'throws') throw new Error('fetch failed');
        if (how) return { sent: 0, pruned: 0, reached: [], missed: how === 'missed' ? [who] : [] };
        got.push(`${run} ${who} ${tag}`);
        return { sent: 1, pruned: 0, reached: [who], missed: [] };
      });
    }
    return got;
  }

  it('comes on the next run for the person it failed for, and only for them', async () => {
    expect(await morning([push('a')], (run, who) => (run === 1 && who === 'ava' ? 'throws' : null))).toEqual(['1 noa a', '2 ava a']);
    expect(await morning([push('a')], (run, who) => (run < 3 && who === 'ava' ? 'missed' : null))).toEqual(['1 noa a', '3 ava a']);
  });

  it('comes on the next run when working out the push failed', async () => {
    let calls = 0;
    const broken: MorningPush = { ...push('a'), plans: (claimed) => (calls++ === 0 ? Promise.reject(new Error('no answer')) : push('a').plans(claimed)) };
    expect(await morning([broken], () => null)).toEqual(['2 ava a', '2 noa a']);
  });

  it('never sends a reminder that went out a second time, even when another one failed', async () => {
    expect(await morning([push('a', ['ava']), push('b', ['ava'])], (_, __, tag) => (tag === 'b' ? 'missed' : null))).toEqual(['1 ava a']);
  });

  it('leaves the day claimed for someone with no working device, and for someone with nothing due', async () => {
    let tries = 0;
    await morning([push('a', ['ava'])], () => (tries++, 'no device'));
    expect(tries).toBe(1);
  });
});

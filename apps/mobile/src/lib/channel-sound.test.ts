// A notification channel's `sound` is the name of a sound file built into the
// app. There is none, so any name logs an error at each start (HOUP-761: a red
// screen on a development build). A channel with no `sound` rings with the
// phone's own sound, and `sound: null` is silent.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const SRC = path.resolve(__dirname, '..');

it('no notification channel names a sound file', () => {
  const channels = (readdirSync(SRC, { recursive: true }) as string[])
    .filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.'))
    .flatMap((f) => [...readFileSync(path.join(SRC, f), 'utf8').matchAll(/setNotificationChannelAsync\([^{]*\{([^}]*)\}/g)].map((m) => ({ f, options: m[1] })));
  expect(channels.length).toBeGreaterThan(0);
  expect(channels.filter(({ options }) => /\bsound:(?!\s*null\b)/.test(options)).map(({ f }) => f)).toEqual([]);
});

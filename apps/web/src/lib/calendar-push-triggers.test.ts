// The database tells calendar-push about every change its rules read
// (supabase/functions/_shared/calendar-push-rules.ts): a trigger that skipped
// the deleted column left a deleted viewing in Google Calendar for good.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it.each(['task', 'appointment'])('hears from the database when a %s is deleted', (kind) => {
  const dir = join(__dirname, '../../../../supabase/migrations');
  const start = `create trigger trg_calendar_push_${kind}_upd`;
  const latest = readdirSync(dir)
    .sort()
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .filter((sql) => sql.includes(start))
    .pop()!;
  const trigger = latest.slice(latest.lastIndexOf(start));
  expect(trigger.slice(0, trigger.indexOf(';'))).toContain('old.deleted is distinct from new.deleted');
});

// A memoised row (ui memoRow) draws again only when its props change. A row
// that works out "Today", "Tomorrow", "2d overdue" or "3d ago" from the
// clock in render keeps yesterday's label after midnight, until something
// else redraws it. Rows read the day from the shared day clock instead (core
// hooks/use-today.ts: useToday), which redraws every listening row once when
// the local day turns, with one timer for the whole app.
//
// Two rules, over apps/mobile/src and packages/ui/src, in row files (named
// `*-row.tsx`, `*-card.tsx`, `*Row.tsx`, `*Card.tsx`, or wrapping a row in
// memoRow):
// 1. No `todayISO()` call: take `const today = useToday()` and pass it on.
// 2. A memoRow file that calls a clock-reading date helper (timeAgo,
//    daysUntilISO, formatRelativeDay, dueDayLabel, feedRowWhen) also calls
//    useToday(), so the row redraws when the day turns.
// BASELINE_* hold the files left when the rule arrived (2026-12-20). They
// only shrink: move the row onto useToday and delete its line. A stale line
// only warns (scripts/guard-baseline.mjs), so merge order cannot break main.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');
const ROOTS = ['apps/mobile/src', 'packages/ui/src'];

const BASELINE_TODAY_CALLS: Record<string, number> = {};
const BASELINE_NO_DAY_CLOCK: string[] = [];

const ROW_NAME = /(-(row|card)s?|Row|Card)\.tsx$/;
const TODAY_CALL = /\btodayISO\(\)/g;
const CLOCK_HELPER = /\b(timeAgo|daysUntilISO|formatRelativeDay|dueDayLabel|feedRowWhen)\(/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [full] : [];
  });
}

/** The file without its comments: a comment may name a helper. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('rows read the day from the shared day clock', () => {
  const todayCalls = new Map<string, number>();
  const noDayClock: string[] = [];
  for (const root of ROOTS) {
    for (const full of files(path.join(repoRoot, root))) {
      const rel = path.relative(repoRoot, full).split(path.sep).join('/');
      const src = code(readFileSync(full, 'utf8'));
      const memoised = /\bmemoRow\(/.test(src) && !rel.endsWith('lib/memo-row.tsx');
      if (!memoised && !ROW_NAME.test(rel)) continue;
      const n = (src.match(TODAY_CALL) ?? []).length;
      if (n > 0) todayCalls.set(rel, n);
      if (memoised && CLOCK_HELPER.test(src) && !/\buseToday\(/.test(src)) noDayClock.push(rel);
    }
  }

  it('calls no todayISO() in a row', () => {
    checkBaseline({
      name: 'day-clock-guard BASELINE_TODAY_CALLS',
      counts: todayCalls,
      baseline: BASELINE_TODAY_CALLS,
      fix: 'Read the day with useToday() from @homeup/core (see this test\'s header)',
    });
  });

  it('subscribes every memoised row that prints a relative date to the day clock', () => {
    checkBaseline({
      name: 'day-clock-guard BASELINE_NO_DAY_CLOCK',
      counts: noDayClock,
      baseline: BASELINE_NO_DAY_CLOCK,
      fix: 'Call useToday() from @homeup/core in the row (see this test\'s header)',
    });
  });
});

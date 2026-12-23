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
//
// Two more, for screens, over both apps, core and packages/ui:
// 3. Nothing keeps the day it opened on: no useMemo or useState that reads the
//    clock once (`useMemo(() => new Date(), [])`, `useState(todayISO())`). A
//    screen left open over midnight, or a phone app brought back the next
//    morning, stayed on yesterday. Take useToday(); for a picked day, week or
//    month use usePickedPeriod or useDayTurn.
// 4. No component or hook sets `const today = todayISO()` in its body: it is
//    right only until midnight, and nothing draws it again. Take useToday().
// BASELINE_* hold the files left when the rule arrived (2026-12-20). They
// only shrink: move the row onto useToday and delete its line. A stale line
// only warns (scripts/guard-baseline.mjs), so merge order cannot break main.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');
const ROOTS = ['apps/mobile/src', 'packages/ui/src'];

const BASELINE_TODAY_CALLS: Record<string, number> = {};
const BASELINE_NO_DAY_CLOCK: string[] = [];

/** Screens and hooks that keep the time they opened at on purpose. */
const BASELINE_KEPT_DAY: Record<string, number> = {
  'packages/core/src/home/use-minute-clock.ts': 1, // Home's minute clock, read again every minute
  'apps/web/src/app/calendar/page.tsx': 3, // the booking form's first date, set again as it opens
  'apps/mobile/src/app/(tabs)/calendar/index.tsx': 1, // the shown day, moved on by useDayTurn
};
const BASELINE_BODY_TODAY: Record<string, number> = {};

const SCREEN_ROOTS = ['apps/mobile/src', 'apps/web/src', 'packages/core/src', 'packages/ui/src'];
const CLOCK_READ = String.raw`(?:new Date\(\)|todayISO\(\)|(?:localDateISO|toISODate|monthStartOf|monthKeyOf|mealWeekStart|monthKeys)\((?:new Date\(\)|todayISO\(\)))`;
const KEPT_DAY = new RegExp(
  String.raw`useState(?:<[^>()]*>)?\(\s*(?:\(\)\s*=>\s*)?${CLOCK_READ}|useMemo\(\s*\(\)\s*=>\s*\[?${CLOCK_READ}[^;]*?,\s*\[\s*\]\s*\)`,
  'g',
);
const OWNER = /^(?:export )?(?:default )?(?:async )?(?:function|const) (\w+)/;

/** `const today = todayISO()` (or a new Date() day) in the body of a hook or component. */
function bodyTodays(src: string): number {
  let owner = '';
  let n = 0;
  for (const line of src.split('\n')) {
    owner = OWNER.exec(line)?.[1] ?? owner;
    if (/^  const \w+ = (todayISO\(\)|(localDateISO|toISODate)\(new Date\(\)\));/.test(line) && /^(use[A-Z]|[A-Z][a-z])/.test(owner)) n += 1;
  }
  return n;
}

const ROW_NAME = /(-(row|card)s?|Row|Card)\.tsx$/;
const TODAY_CALL = /\btodayISO\(\)/g;
const CLOCK_HELPER = /\b(timeAgo|daysUntilISO|formatRelativeDay|dueDayLabel|feedRowWhen)\(/;

function files(dir: string, ext = /\.tsx$/): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full, ext);
    return ext.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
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

describe('screens follow the shared day clock', () => {
  const keptDay = new Map<string, number>();
  const bodyToday = new Map<string, number>();
  for (const root of SCREEN_ROOTS) {
    for (const full of files(path.join(repoRoot, root), /\.tsx?$/)) {
      const rel = path.relative(repoRoot, full).split(path.sep).join('/');
      // Drawn once by the launcher, outside React: no hooks, and each sync draws it afresh.
      if (/widgets\/\w+Widget\.tsx$/.test(rel) || rel.includes('/app/api/')) continue;
      const src = code(readFileSync(full, 'utf8'));
      const kept = (src.match(KEPT_DAY) ?? []).length;
      if (kept > 0) keptDay.set(rel, kept);
      const body = bodyTodays(src);
      if (body > 0) bodyToday.set(rel, body);
    }
  }

  it('knows the ways a day gets kept', () => {
    const kept = (src: string) => (src.match(KEPT_DAY) ?? []).length;
    expect(kept('const a = React.useMemo(() => localDateISO(new Date()), []);')).toBe(1);
    expect(kept('const now = useMemo(() => new Date(), []);')).toBe(1);
    expect(kept('const [m, setM] = useState(() => monthStartOf(new Date()));')).toBe(1);
    expect(kept('const keys = useMemo(() => [monthKeyOf(new Date())], []);')).toBe(1);
    expect(kept('const now = useMemo(() => new Date(), [today]);')).toBe(0);
  });

  it('keeps no day read once at mount', () => {
    checkBaseline({
      name: 'day-clock-guard BASELINE_KEPT_DAY',
      counts: keptDay,
      baseline: BASELINE_KEPT_DAY,
      fix: "Take the day from useToday(), or usePickedPeriod / useDayTurn for a picked one (see this test's header)",
    });
  });

  it('reads today in a hook or component through useToday()', () => {
    checkBaseline({
      name: 'day-clock-guard BASELINE_BODY_TODAY',
      counts: bodyToday,
      baseline: BASELINE_BODY_TODAY,
      fix: "Take the day from useToday() in @homeup/core (see this test's header)",
    });
  });
});

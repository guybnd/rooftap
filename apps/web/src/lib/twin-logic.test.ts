// A screen exists twice, in apps/web and in apps/mobile, but what it does lives
// once, in a core hook that hands both screens ready props (HOUP-1107). Copied
// logic drifts: a fix or a new rule reaches one app and not the other.
//
// The test reads the statements inside every web component and hook (state,
// memos, effects, handlers), leaves the markup out, and counts those that some
// phone file holds word for word. Naming what a hook returns does not count,
// and neither do statements under 60 characters. To see a file's copies:
//
//   node scripts/twin-logic.mjs <part of the path>
//
// The baseline holds what is left and only shrinks (scripts/guard-baseline.mjs).
import { describe, expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';
import { logicStatements, twinLogic } from '../../../../scripts/twin-logic.mjs';
import { TWIN_LOGIC_BASELINE } from './twin-logic-baseline';

describe('screen logic the web and the phone share', () => {
  it('is written once, in core', () => {
    const counts = Object.fromEntries(twinLogic().map((f) => [f.file, f.statements.length]));
    checkBaseline({
      name: 'TWIN_LOGIC_BASELINE',
      counts,
      baseline: TWIN_LOGIC_BASELINE,
      fix: 'Move the shared logic to a hook in packages/core and call it from both screens. `node scripts/twin-logic.mjs <file>` lists the statements',
    });
  });

  it('counts logic, and not markup or the lines that bind a screen to core', () => {
    const source = `
      export function Page() {
        const page = useSetupPage({ groupId: group?.id, currentUserId, restoreAfterMount: true });
        const { search, setSearch, roomFilter, setRoomFilter, statusSegment } = page.filters;
        const shown = React.useMemo(() => items.filter((i) => i.room === roomFilter && !i.deleted), [items, roomFilter]);
        return <Row onPress={() => { items.forEach((i) => save(i.id, { status: 'installed', at: now, by: currentUserId })); }} />;
      }`;
    const web = source.replace('React.useMemo', 'useMemo').replaceAll("'", '"');
    const phone = logicStatements('a.tsx', source);
    expect(phone).toHaveLength(2);
    expect(logicStatements('b.tsx', web)).toEqual(phone);
  });
});

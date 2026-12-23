// Every page with a lede wears the one page head (HOUP-808): it shrinks into
// the slim bar as the page scrolls, on phone and web alike, and a new look
// for it is one change. A page that draws a HeroLede of its own would keep a
// header that scrolls away.
//
// EXEMPT holds the files that draw a lede on purpose, each with its reason.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../..');

const EXEMPT: Record<string, string> = {
  'apps/mobile/src/app/(tabs)/home/index.tsx': "Home folds with its own header (pop-shrink-header), the one this head was drawn after",
  'apps/web/src/app/home/summary-hero.tsx': 'Home, as on the phone',
  'apps/mobile/src/app/(tabs)/calendar/index.tsx': 'the calendar grid scrolls under a head that stays',
  'apps/web/src/app/calendar/page.tsx': 'the calendar, as on the phone',
  'apps/mobile/src/app/dev-loading-shape.tsx': 'a developer page for the loading shapes',
  // Pages under a page, with a way back at their top instead of buttons.
  'apps/mobile/src/app/checklists/templates.tsx': 'a page under Checklists',
  'apps/web/src/app/checklists/templates/page.tsx': 'a page under Checklists',
  'apps/mobile/src/app/shopper/[id].tsx': 'one item of Shopper',
  'apps/web/src/app/shopper/[id]/page.tsx': 'one item of Shopper',
  'apps/mobile/src/app/shopper/scout/[id].tsx': 'one search of Shopper',
  'apps/web/src/app/shopper/scout/[id]/page.tsx': 'one search of Shopper',
  'apps/mobile/src/features/costs/money-view.tsx': 'every payment, a page under Costs',
  'apps/web/src/app/costs/money-view.tsx': 'every payment, a page under Costs',
  // Sheets.
  'apps/mobile/src/features/recipes/add-missing-sheet.tsx': 'a sheet',
  'apps/web/src/app/recipes/add-missing-sheet.tsx': 'a sheet',
  'apps/mobile/src/features/recipes/scan-match-sheet.tsx': 'a sheet',
  'apps/web/src/app/recipes/scan-match-sheet.tsx': 'a sheet',
  // A wide screen's file browser: folder tree, files and preview side by side.
  'apps/web/src/app/documents/page.tsx': 'the wide file browser draws its own; the phone width page uses the head',
};

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'apps/web/src/app', 'apps/web/src/components', 'apps/mobile/src'], { cwd: repoRoot, encoding: 'utf8' })
  .split('\n')
  .filter((f) => f.endsWith('.tsx') && !f.includes('.test.') && !f.startsWith('apps/web/src/components/ui/'));
const read = (f: string) => readFileSync(path.join(repoRoot, f), 'utf8');

describe('the page head', () => {
  it('is what every page with a lede uses', () => {
    const own = files.filter((f) => /<HeroLede\b/.test(read(f)));
    expect(own.filter((f) => !(f in EXEMPT))).toEqual([]);
    // An entry that no longer draws a lede leaves the list.
    expect(Object.keys(EXEMPT).filter((f) => !own.includes(f))).toEqual([]);
  });

  it('is on the same pages on the phone and on the web', () => {
    // RecordListPage draws the head of Cars, Places and Contacts.
    // A section's page, or one of the views that share a section with it.
    const page = (f: string) => /\/(meal-week|care-view)\.tsx$/.exec(f)?.[1] ?? /\/(?:app|features|components)\/(?:\(tabs\)\/)?([^/]+)\//.exec(f)?.[1];
    const pages = (root: string) => files.filter((f) => f.startsWith(root) && /^(?!\s*(?:\/\/|\*|\{?\/\*)).*<(?:PageHead|RecordListPage)\b/m.test(read(f))).map(page).filter((p) => p !== undefined);
    const phone = [...new Set(pages('apps/mobile/'))].sort();
    expect(phone).toEqual([...new Set(pages('apps/web/'))].sort());
    expect(phone.length).toBeGreaterThanOrEqual(18);
  });

  // PageHead itself throws outside a page scroller (packages/ui page-head.tsx), so a screen test finds a head put in a plain one.
  it('is what a phone page hands to PageList or PageScroll', () => {
    const phone = files.filter((f) => f.startsWith('apps/mobile/') && f !== 'apps/mobile/src/components/page-scroll.tsx');
    const scrolls = phone.filter((f) => /<Page(List|Scroll)\b/.test(read(f)));
    expect(scrolls.filter((f) => !/\bhead=\{/.test(read(f)))).toEqual([]);
    expect(phone.filter((f) => /ListHeaderComponent=\{\s*<\w*Head\b/.test(read(f)) && /<PageHead\b/.test(read(f)))).toEqual([]);
  });

  // space-y puts the page's gap under each block, and the bigger of two touching margins wins, so a smaller top margin on
  // the block after the head changes nothing. The head's own bottom margin (`!mb-2`) does.
  it('says how close the next block sits on the head itself', () => {
    const web = files.filter((f) => f.startsWith('apps/web/') && /<PageHead\b/.test(read(f)));
    expect(web.filter((f) => /!mt-[1-9]/.test(read(f)))).toEqual([]);
  });

  it('leaves room for its slim bar when a phone page scrolls to an item', () => {
    const jumps = files.filter((f) => f.startsWith('apps/mobile/') && /<Page(List|Scroll)\b/.test(read(f)) && /scrollTo\(\{ y: (?!0)|viewPosition: 0\b(?!\.)/.test(read(f)));
    expect(jumps).not.toEqual([]);
    expect(jumps.filter((f) => !/useFoldedBarClearance\(\)/.test(read(f)))).toEqual([]);
  });
});

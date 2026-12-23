// A settings panel is only its look. What it loads, saves and says when a save
// is refused lives in one core hook that both apps draw from, built on
// useServerSetting (packages/core/src/data/use-server-setting.ts) for a value
// the server keeps, or useSaveSettings (use-user-setting.ts) for a user_settings
// column. A panel that handles its own failed save needs a `catch`, so this
// test counts those. The baseline only shrinks.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');

// What was left when the rule arrived (2026-12-23). Move a panel to a core hook, then lower or delete its line.
const BASELINE: Record<string, number> = {
  'apps/mobile/src/features/settings/panels/api-keys-settings.tsx': 5,
  'apps/mobile/src/features/settings/panels/app-updates.tsx': 3,
  'apps/mobile/src/features/settings/panels/appointment-settings.tsx': 1,
  'apps/mobile/src/features/settings/panels/bank-import-settings.tsx': 1,
  'apps/mobile/src/features/settings/panels/cpu-profile-settings.tsx': 1,
  'apps/mobile/src/features/settings/panels/household-settings.tsx': 1,
  'apps/mobile/src/features/settings/panels/navigation-settings.tsx': 1,
  'apps/mobile/src/features/settings/panels/notifications-settings.tsx': 3,
  'apps/mobile/src/features/settings/panels/pat-settings.tsx': 5,
  'apps/mobile/src/features/settings/panels/section-preferences.tsx': 1,
  'apps/mobile/src/features/settings/panels/server-settings.tsx': 1,
  'apps/mobile/src/features/settings/panels/server-update.tsx': 2,
  'apps/mobile/src/features/settings/panels/setup-stores-settings.tsx': 1,
  'apps/web/src/components/api-keys-settings.tsx': 6,
  'apps/web/src/components/calendar-setup.tsx': 4,
  'apps/web/src/components/delete-account-settings.tsx': 2,
  'apps/web/src/components/notifications-settings.tsx': 2,
  'apps/web/src/components/pat-settings.tsx': 5,
  'apps/web/src/components/server-update.tsx': 2,
  'apps/web/src/components/setup-stores-settings.tsx': 1,
};

/** The failures one file handles itself: `catch {`, `catch (err) {` and `.catch(`. */
export function ownCatches(source: string): number {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');
  return (code.match(/\bcatch\s*[({]/g) ?? []).length;
}

/** Every file that draws a panel: it uses its app's settings-panel parts. */
function panels(): string[] {
  const out = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'apps/web/src/components', 'apps/mobile/src/features/settings/panels'], { cwd: repoRoot, encoding: 'utf8' });
  return out
    .split('\n')
    .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx') && existsSync(path.join(repoRoot, f)))
    .filter((f) => /from ['"](@\/components|\.)\/settings-panel['"]/.test(readFileSync(path.join(repoRoot, f), 'utf8')));
}

describe('settings panels keep their logic in core', () => {
  it('counts a failure handled in the panel, not one named in a comment', () => {
    expect(ownCatches('try { await save(); } catch (err) { setValue(before); }\nload().catch(() => {});')).toBe(2);
    expect(ownCatches('// catch (this)\nconst { status } = useUpBankSettings(upBankApi);')).toBe(0);
  });

  it('finds the panels of both apps', () => {
    const found = panels();
    expect(found).toContain('apps/web/src/components/up-bank-settings.tsx');
    expect(found).toContain('apps/mobile/src/features/settings/panels/up-bank-settings.tsx');
  });

  it('has no new panel with its own load and save', () => {
    const counts: Record<string, number> = {};
    for (const file of panels()) {
      const n = ownCatches(readFileSync(path.join(repoRoot, file), 'utf8'));
      if (n > 0) counts[file] = n;
    }
    checkBaseline({
      name: 'settings panels with their own load and save',
      counts,
      baseline: BASELINE,
      fix: 'Move the state into a core hook both apps use, on useServerSetting or useServerWork (packages/core/src/data/use-server-setting.ts).',
    });
  });
});

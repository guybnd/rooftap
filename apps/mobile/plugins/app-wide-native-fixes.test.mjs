import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// HOUP-981 guard. Both fixes live once, below every screen, so new screens
// inherit them with no code of their own:
// - content capture is switched off at the window (one config plugin),
// - Reanimated skips UI-thread events that no worklet waits for (one patch).
// This test fails if either stops reaching the build: the plugin is dropped
// from app.config.ts, or Reanimated is bumped past the patched version.

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const require = createRequire(import.meta.url);

describe('app-wide native speed fixes', () => {
  it('app.config.ts registers the content capture plugin', () => {
    const config = readFileSync(join(here, '..', 'app.config.ts'), 'utf8');
    expect(config).toContain("'./plugins/content-capture-off'");
  });

  it('the Reanimated patch matches the installed Reanimated and is applied', () => {
    const { version } = require('react-native-reanimated/package.json');
    const patches = readdirSync(join(root, 'patches')).filter((f) => f.startsWith('react-native-reanimated+'));
    expect(patches).toEqual([`react-native-reanimated+${version}.patch`]);

    const nodesManager = readFileSync(
      require.resolve('react-native-reanimated/android/src/main/java/com/swmansion/reanimated/NodesManager.kt'),
      'utf8',
    );
    expect(nodesManager).toContain('isAnyHandlerWaitingForEvent(uiEventName, event.viewTag)');
  });
});

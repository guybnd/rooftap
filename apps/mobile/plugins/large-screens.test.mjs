import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { removeOrientationLimits } = require('./large-screens.js');

describe('removeOrientationLimits', () => {
  it('drops the orientation and resize limits from the app and its activities', () => {
    const manifest = {
      manifest: {
        application: [
          {
            $: { 'android:name': '.MainApplication', 'android:resizeableActivity': 'false' },
            activity: [
              {
                $: {
                  'android:name': '.MainActivity',
                  'android:screenOrientation': 'portrait',
                  'android:launchMode': 'singleTask',
                },
              },
            ],
          },
        ],
      },
    };
    const out = removeOrientationLimits(manifest);
    const app = out.manifest.application[0];
    expect(app.$['android:resizeableActivity']).toBeUndefined();
    expect(app.activity[0].$['android:screenOrientation']).toBeUndefined();
    expect(app.activity[0].$['android:launchMode']).toBe('singleTask');
  });
});

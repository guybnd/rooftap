import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { addProfileable } = require('./profileable.js');

describe('profileable plugin', () => {
  it('marks the app profileable by the shell, once', () => {
    const manifest = { manifest: { application: [{ $: { 'android:name': '.MainApplication' } }] } };
    const out = addProfileable(addProfileable(manifest));
    expect(out.manifest.application[0].profileable).toEqual([{ $: { 'android:shell': 'true' } }]);
    expect(out.manifest.application[0].$['android:name']).toBe('.MainApplication');
  });
});

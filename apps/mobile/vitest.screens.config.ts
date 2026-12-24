import path from 'node:path';
import { testLimits } from '@homeup/config/vitest-limits.mjs';
import { defineConfig } from 'vitest/config';

// Screen render tests (src/test/*.screen.test.tsx): the real phone screens on
// react-native-web in jsdom, with native modules stubbed (src/test/screen-setup.tsx)
// and rows served through the real stores (src/test/render-screen.tsx). The
// pure-logic suite stays on vitest.config.ts.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^react-native$/, replacement: 'react-native-web' },
      { find: /^@\/(.*)$/, replacement: path.resolve(__dirname, 'src/$1') },
    ],
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.screen.test.tsx'],
    setupFiles: ['@homeup/config/vitest-unmount.mjs', 'src/test/screen-setup.tsx'],
    // The real list part, for a test that unmocks it (list-reflow-real).
    server: { deps: { inline: [/@shopify\/flash-list/] } },
    ...testLimits,
  },
});

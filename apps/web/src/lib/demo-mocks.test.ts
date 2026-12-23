// The landing page's live demo swaps core's readiness hooks for its own
// stand-in (landing-static/demo/mocks/use-store-loaded.ts). A hook added in core
// but not there broke the demo build, which only CI's slow web build runs
// (HOUP-1116). This says so in the unit tests.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const web = path.resolve(__dirname, '../..');
const exportsOf = (file: string) => [...readFileSync(path.resolve(web, file), 'utf8').matchAll(/^export (?:async )?(?:function|const|class) (\w+)/gm)].map((m) => m[1]);

it("the demo's stand-in has every readiness hook core exports", () => {
  const core = exportsOf('../../packages/core/src/data/use-store-loaded.ts');
  expect(core).toContain('useStoreAnswered');
  const mock = exportsOf('landing-static/demo/mocks/use-store-loaded.ts');
  expect(core.filter((name) => !mock.includes(name)), 'add it to landing-static/demo/mocks/use-store-loaded.ts').toEqual([]);
});

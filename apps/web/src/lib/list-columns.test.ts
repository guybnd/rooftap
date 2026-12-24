// Legend made {} of an emptied list when the server row came in under it, which
// crashed every screen that reads the list. The patch in patches/ ends that, and
// LIST_COLUMNS mends copies saved before it. This fails when a synced table gets
// an array column that is not on the list, or a build installs without the patch.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { internal } from '@legendapp/state';
import { describe, expect, it } from 'vitest';
import { LIST_COLUMNS } from '@homeup/core';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

describe('lists in synced rows', () => {
  it('every array column of a synced table is mended', () => {
    const synced = new Set(
      readdirSync(at('../../../../packages/core/src'), { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith('.ts') && !file.includes('.test.'))
        .flatMap((file) => [...readFileSync(at(`../../../../packages/core/src/${file}`), 'utf8').matchAll(/createGroupStore<[^(]*\(\{\s*collection: '(\w+)'/g)].map((m) => m[1])),
    );
    expect(synced.size).toBeGreaterThan(30);
    const missing = [...readFileSync(at('../../../../packages/core/src/database.types.ts'), 'utf8').matchAll(/^ {6}(\w+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\}/gm)]
      .filter(([, table]) => synced.has(table))
      .flatMap(([, table, row]) => [...row.matchAll(/^ {10}(\w+): .*\[\]/gm)].map((m) => [table, m[1]]))
      .filter(([, column]) => !LIST_COLUMNS.includes(column));
    expect(missing).toEqual([]);
  });

  it('a waiting list replaces the one from the server', () => {
    const lay = (server: unknown, waiting: unknown) => internal.setAtPath({ a: { tags: server } }, ['a', 'tags'], ['object', 'object'], waiting, 'merge');
    expect(lay(null, [])).toEqual({ a: { tags: [] } });
    expect(lay(['b', 'c'], ['d'])).toEqual({ a: { tags: ['d'] } });
  });

  it('the self-host image installs with the patches', () => {
    const lines = readFileSync(at('../../../../Dockerfile'), 'utf8').split('\n');
    const copied = lines.findIndex((line) => line.startsWith('COPY patches '));
    expect(copied).toBeGreaterThan(-1);
    expect(copied).toBeLessThan(lines.findIndex((line) => line.startsWith('RUN npm ci')));
  });
});

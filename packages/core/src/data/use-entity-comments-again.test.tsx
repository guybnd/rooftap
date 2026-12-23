// @vitest-environment jsdom
// HOUP-1117: comments are read again when the server is back. A comment posted
// while that read was on its way must stay on screen, and nothing the read
// brought may be lost.
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { EntityComment } from '../comments';
import { resetReachForTests, setDeviceOnline } from './reach';
import { useEntityComments } from './use-entity-comments';

const server = vi.hoisted(() => ({ rows: [] as unknown[], list: vi.fn(), post: vi.fn() }));
vi.mock('../comments', async (original) => ({ ...(await original<object>()), listEntityComments: server.list, postEntityComment: server.post }));
vi.mock('./group-realtime', () => ({ useTableRealtime: () => {} }));

afterEach(() => {
  resetReachForTests();
  vi.clearAllMocks();
});
const row = (id: string): EntityComment => ({ id, user_id: 'u', content: id, created_at: '2026-12-01T00:00:00Z' }) as EntityComment;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const client = {} as never;
const target = { table: 'household_task_comments', fkColumn: 'household_task_id', entityId: 't1' };

it('a comment posted while the list is read again stays', async () => {
  server.list.mockResolvedValueOnce([row('a')]);
  const { result } = renderHook(() => useEntityComments(client, target, 'u'));
  await flush();
  // Back in reach: the read starts before the post and lands after it.
  let land: (rows: EntityComment[]) => void = () => {};
  server.list.mockReturnValueOnce(new Promise((r) => (land = r)));
  await act(async () => { setDeviceOnline(false); setDeviceOnline(true); });
  server.post.mockResolvedValue(row('mine'));
  await act(async () => { await result.current.addComment('mine'); });
  server.list.mockResolvedValue([row('mine'), row('theirs'), row('a')]);
  await act(async () => land([row('theirs'), row('a')]));
  await flush();
  expect(result.current.comments.map((c) => c.id)).toEqual(['mine', 'theirs', 'a']);
  expect(server.list).toHaveBeenCalledTimes(3);
});

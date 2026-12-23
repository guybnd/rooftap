// @vitest-environment jsdom
// HOUP-1117: photos that could not be read are not "no photos", and they come
// in by themselves when the server is back.
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { resetReachForTests, setDeviceOnline } from '../../data/reach';
import { configureStoreEnvironment, type StoreEnvironment } from '../../data/store-environment';
import { usePhotoGallery } from './use-photo-gallery';

const server = vi.hoisted(() => ({ list: vi.fn(), remove: vi.fn() }));
vi.mock('./photos', () => ({ listApartmentPhotos: server.list, deleteApartmentPhoto: server.remove }));
configureStoreEnvironment({ supabase: {} } as unknown as StoreEnvironment);
afterEach(() => {
  resetReachForTests();
  vi.clearAllMocks();
});
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const open = () => renderHook(() => usePhotoGallery({ apartmentId: 'a1', isOnline: true, read: vi.fn() }));
const answer = { photos: [{ id: 'p1' }, { id: 'p2' }], urls: {} };

it('a failed read says so, and the photos come when the server is back', async () => {
  setDeviceOnline(false);
  server.list.mockRejectedValueOnce(new Error('Network request failed'));
  const { result } = open();
  await flush();
  expect(result.current.loadFailed).toBe(true);
  server.list.mockResolvedValue(answer);
  await act(async () => setDeviceOnline(true));
  await flush();
  expect(result.current.photos).toHaveLength(2);
  expect(result.current.loadFailed).toBe(false);
});

it('a read that crosses a delete does not bring the photo back', async () => {
  server.list.mockResolvedValue(answer);
  const { result } = open();
  await flush();
  let deleted: (ok: boolean) => void = () => {};
  server.remove.mockReturnValue(new Promise((r) => (deleted = r)));
  let done: Promise<void> = Promise.resolve();
  act(() => void (done = result.current.remove(result.current.photos[0])));
  await act(async () => result.current.reload());
  await act(async () => {
    deleted(true);
    await done;
  });
  expect(result.current.photos.map((p) => p.id)).toEqual(['p2']);
});

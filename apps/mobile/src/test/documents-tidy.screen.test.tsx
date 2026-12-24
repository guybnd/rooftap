// @vitest-environment jsdom
// HOUP-1133: a Tidy run goes on when the person opens another tab. What it
// changed must not come up over that tab: its list waits for Documents.
import { act, fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ME } from './screen-state';

const focus = vi.hoisted(() => {
  let on = true;
  const heard = new Set<() => void>();
  return {
    get: () => on,
    set: (next: boolean) => {
      on = next;
      heard.forEach((fn) => fn());
    },
    subscribe: (fn: () => void) => {
      heard.add(fn);
      return () => void heard.delete(fn);
    },
  };
});
vi.mock('expo-router', async () => {
  const { stubModule: stub } = await import('./stub-module');
  const React = await import('react');
  return stub({
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
    usePathname: () => '/documents',
    useSegments: () => [],
    useFocusEffect: () => {},
    useIsFocused: () => React.useSyncExternalStore(focus.subscribe, focus.get),
    useNavigation: () => ({ setOptions: () => {}, addListener: () => () => {} }),
  });
});
vi.mock('@/lib/api-client', async (real) => ({
  ...(await real<object>()),
  api: { json: async () => ({ title: 'Mazda rego', docType: 'vehicle', folderId: 'car', newFolder: null, expiryDate: null, tags: [], by: 'model' }), fetch: async () => new Response('{}') },
}));
const { renderScreen } = await import('./render-screen');
const { default: Documents } = await import('../app/(tabs)/documents/index');

const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

it('the list of what a run changed waits until its tab is on the screen again', async () => {
  const file = { id: 'scan', title: null, filename: 'scan0031.pdf', doc_type: 'other', source: 'upload', storage_path: 'g/scan.pdf', uploaded_by: ME, mime_type: 'application/pdf' };
  const page = await renderScreen(Documents, { tables: { documents: [file], document_folders: [{ id: 'car', name: 'Car', parent_id: null, created_by: ME }] as never }, modules: ['household', 'documents'] });
  fireEvent.click(screen.getByText('Tidy'));
  act(() => focus.set(false));
  await wait(2500);
  expect(page.text()).toContain('Car1 document');
  expect(screen.queryByText('1 file tidied')).toBeNull();
  act(() => focus.set(true));
  expect(await screen.findByText('1 file tidied')).toBeTruthy();
  page.unmount();
});

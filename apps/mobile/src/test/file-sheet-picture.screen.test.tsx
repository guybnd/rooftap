// HOUP-1210: the file sheet showed an icon for every PDF, because a phone's
// picture view can't draw one. It now shows the server's picture of the first
// page, and keeps the icon when the server has none.
import * as React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { configureDocumentStorage, type UnifiedDocument } from '@homeup/core';

vi.mock('expo-image', () => ({
  Image: ({ source, contentPosition, onLoad, onError }: { source: { uri: string }; contentPosition?: string; onLoad?: () => void; onError?: () => void }) => (
    <img alt="picture" src={source.uri} data-from={contentPosition} onLoad={onLoad} onError={onError} />
  ),
}));

const { renderScreen } = await import('./render-screen');
const { DocumentFileSheet } = await import('../components/documents/file-sheet');

const file = (filename: string) =>
  ({ key: filename, filename, title: 'Home policy', docType: 'insurance', source: 'capture', storagePath: `g/d/${filename}`, bucket: 'documents', tags: [], uploadedBy: null, folderId: null, expiryDate: null, createdAt: '2026-12-01T00:00:00Z', impliedEntity: null }) as unknown as UnifiedDocument;

const nothing = () => {};
const sheet = (filename: string) => {
  const doc = file(filename);
  return () => (
    <DocumentFileSheet doc={doc} onClose={nothing} folders={[]} docLinks={[]} costNames={{}} memberProfiles={{}} reminderTaskId={null} opening={false} onOpen={nothing} onEdit={nothing} onShare={nothing} onMove={nothing} onSetReminder={nothing} onOpenReminder={null} onOpenLink={nothing} />
  );
};

const server = (answer: (path: string) => unknown) => configureDocumentStorage({ postJson: async (path: string) => answer(path), putFile: async () => 200 } as never);
afterEach(() => configureDocumentStorage(null));

it("shows a PDF's first page from its top", async () => {
  server((path) => (path === '/api/storage/preview' ? { url: 'https://files/page-one.webp' } : { url: 'https://files/raw' }));
  const page = await renderScreen(sheet('policy.pdf'), {});
  const picture = await screen.findByAltText('picture');
  expect(picture.getAttribute('src')).toBe('https://files/page-one.webp');
  expect(picture.getAttribute('data-from')).toBe('top');
  expect(screen.queryByText('Tap to open')).toBeNull();
  page.unmount();
});

it('still shows a photo as itself', async () => {
  server((path) => ({ url: path === '/api/storage' ? 'https://files/photo.jpg' : 'https://files/wrong' }));
  const page = await renderScreen(sheet('photo.jpg'), {});
  expect((await screen.findByAltText('picture')).getAttribute('src')).toBe('https://files/photo.jpg');
  page.unmount();
});

it('keeps the icon when the server has no picture', async () => {
  server(() => {
    throw Object.assign(new Error('404'), { status: 404 });
  });
  const page = await renderScreen(sheet('policy.pdf'), {});
  expect(await screen.findByText('Tap to open')).toBeTruthy();
  expect(screen.queryByAltText('picture')).toBeNull();
  page.unmount();
});

it('waits for the picture itself, and falls back to the icon when it does not come', async () => {
  server(() => ({ url: 'https://files/page-one.webp' }));
  const page = await renderScreen(sheet('policy.pdf'), {});
  const picture = await screen.findByAltText('picture');
  expect(screen.queryByRole('progressbar')).toBeTruthy();
  fireEvent.load(picture);
  expect(screen.queryByRole('progressbar')).toBeNull();
  fireEvent.error(picture);
  expect(await screen.findByText('Tap to open')).toBeTruthy();
  expect(screen.queryByAltText('picture')).toBeNull();
  page.unmount();
});

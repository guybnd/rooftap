// HOUP-1057: adding a doc on the phone saves at once. The sheet offers only
// where the file comes from; a picked or shared file goes straight to core
// addNewFiles, with no "What is this?" step and no details form after it.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, toast } from '@homeup/ui';

const addNewFiles = vi.fn();
const openRoute = vi.fn();

vi.mock('@homeup/core', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  addNewFiles: (args: unknown) => addNewFiles(args),
}));
vi.mock('@/lib/api-client', () => ({ api: {} }));
vi.mock('@/lib/supabase-client', () => ({ getCurrentSupabaseClient: () => ({}) }));
vi.mock('@/lib/tab-routes', () => ({ useOpenRoute: () => openRoute }));
vi.mock('@/lib/device/document-picker', () => ({
  DocumentPicker: {
    getDocumentAsync: async () => ({
      canceled: false,
      assets: [{ uri: 'file:///cache/AAMI Home New Policy Details.pdf', name: 'AAMI Home New Policy Details.pdf', mimeType: 'application/pdf', size: 2048 }],
    }),
  },
}));
vi.mock('@/lib/device/files', () => ({
  FileSystem: { getInfoAsync: async () => ({ exists: true, size: 2048 }), readAsStringAsync: async () => '', EncodingType: { Base64: 'base64' } },
}));

import { CaptureFlow } from '@/components/documents/capture-flow';

beforeEach(() => {
  addNewFiles.mockReset();
  openRoute.mockReset();
  addNewFiles.mockResolvedValue({ added: [{ id: 'd1' }], failed: [] });
});
afterEach(cleanup);

const QUESTIONS = /What is this|Add this to Rooftap|Expires|Save doc|Document type/;

function sheet(props: Partial<React.ComponentProps<typeof CaptureFlow>> = {}) {
  const onClose = vi.fn();
  render(
    <ThemeProvider themeId="pop-day">
      <CaptureFlow open onClose={onClose} groupId="g1" {...props} />
    </ThemeProvider>
  );
  return { onClose };
}

describe('adding a doc on the phone', () => {
  it('offers where the file comes from and nothing else', () => {
    sheet();
    expect(screen.getByText('Upload a file')).toBeTruthy();
    expect(screen.getByText('Choose photo')).toBeTruthy();
    expect(screen.getByText('Scan or take a photo')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(QUESTIONS);
  });

  it('saves an uploaded file at once and opens Documents', async () => {
    const { onClose } = sheet();
    await act(async () => {
      fireEvent.click(screen.getByText('Upload a file'));
    });
    expect(addNewFiles).toHaveBeenCalledTimes(1);
    const args = addNewFiles.mock.calls[0][0] as { groupId: string; files: { filename: string; uri?: string }[] };
    expect(args.groupId).toBe('g1');
    expect(args.files.map((f) => f.filename)).toEqual(['AAMI Home New Policy Details.pdf']);
    expect(onClose).toHaveBeenCalled();
    expect(openRoute).toHaveBeenCalledWith('/documents');
    expect(document.body.textContent).not.toMatch(QUESTIONS);
  });

  it('stays on the screen when asked (a cost attaches the file to its line)', async () => {
    const onAdded = vi.fn();
    sheet({ stayHere: true, onAdded });
    await act(async () => {
      fireEvent.click(screen.getByText('Upload a file'));
    });
    expect(onAdded).toHaveBeenCalledWith([{ id: 'd1' }]);
    expect(openRoute).not.toHaveBeenCalled();
  });

  it('files into the open folder, and into Just me from My files', async () => {
    sheet({ folderId: 'f1', justMe: true });
    await act(async () => {
      fireEvent.click(screen.getByText('Upload a file'));
    });
    expect(addNewFiles.mock.calls[0][0]).toMatchObject({ folderId: 'f1', justMe: true });
  });

  it('never opens Documents once the sheet was closed mid-upload, even by its owner', async () => {
    let finish: (v: unknown) => void = () => {};
    addNewFiles.mockReturnValue(new Promise((r) => (finish = r)));
    const onClose = vi.fn();
    const ui = (open: boolean) => (
      <ThemeProvider themeId="pop-day">
        <CaptureFlow open={open} onClose={onClose} groupId="g1" />
      </ThemeProvider>
    );
    const { rerender } = render(ui(true));
    await act(async () => {
      fireEvent.click(screen.getByText('Upload a file'));
    });
    expect(addNewFiles).toHaveBeenCalledTimes(1);
    rerender(ui(false));
    await act(async () => finish({ added: [{ id: 'd1' }], failed: [] }));
    expect(openRoute).not.toHaveBeenCalled();
  });

  it('shows why and the ways in when an upload fails', async () => {
    addNewFiles.mockResolvedValue({ added: [], failed: [{ filename: 'a.pdf', error: 'No connection' }] });
    const { onClose } = sheet();
    await act(async () => {
      fireEvent.click(screen.getByText('Upload a file'));
    });
    expect(screen.getByText('a.pdf: No connection')).toBeTruthy();
    expect(screen.getByText('Upload a file')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('a file shared to Rooftap', () => {
  const share = (filename: string, mimeType = 'image/jpeg') => ({ files: [{ uri: `content://x/${filename}`, filename, mimeType }] });
  const ui = (initialShare: ReturnType<typeof share>, onClose = () => {}) => (
    <ThemeProvider themeId="pop-day">
      <CaptureFlow open onClose={onClose} groupId="g1" initialShare={initialShare} />
    </ThemeProvider>
  );

  it('is saved once as the sheet opens, then Documents opens', async () => {
    const onClose = vi.fn();
    const first = share('99917.jpg');
    const { rerender } = render(ui(first, onClose));
    await act(async () => {});
    rerender(ui(first, onClose));
    await act(async () => {});
    expect(addNewFiles).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();
    expect(openRoute).toHaveBeenCalledWith('/documents');
    expect(document.body.textContent).not.toMatch(QUESTIONS);
  });

  it('is saved too when it arrives while another uploads', async () => {
    addNewFiles.mockReturnValueOnce(new Promise(() => {}));
    const { rerender } = render(ui(share('a.jpg')));
    await act(async () => {});
    rerender(ui(share('b.jpg')));
    await act(async () => {});
    const names = addNewFiles.mock.calls.map((c) => (c[0] as { files: { filename: string }[] }).files[0].filename);
    expect(names).toEqual(['a.jpg', 'b.jpg']);
  });

  it('says a second share was refused while the first uploads', async () => {
    const error = vi.spyOn(toast, 'error');
    let finish: (v: unknown) => void = () => {};
    addNewFiles.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const { rerender } = render(ui(share('a.jpg')));
    await act(async () => {});
    rerender(ui(share('b.heic', 'image/heic')));
    await act(async () => {});
    expect(error.mock.calls.flat().join()).toMatch(/b\.heic: Only images/);
    expect(screen.queryByText('Upload a file')).toBeNull();
    await act(async () => finish({ added: [{ id: 'd1' }], failed: [] }));
    expect(openRoute).toHaveBeenCalledWith('/documents');
  });

  it('says why when the type cannot be saved, and never spins forever', async () => {
    render(ui(share('a.heic', 'image/heic')));
    await act(async () => {});
    expect(addNewFiles).not.toHaveBeenCalled();
    expect(document.body.textContent).toMatch(/a\.heic: Only images/);
    expect(screen.getByText('Upload a file')).toBeTruthy();
  });
});

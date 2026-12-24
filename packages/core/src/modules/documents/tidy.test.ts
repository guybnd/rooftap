import { describe, expect, it, vi } from 'vitest';
import { cleanFileReading } from './file-reading';
import { TIDY_MAX_FILES, filesToTidy, hasOnlyFileName, runTidy, tidyLines, tidyPatch,
  tidySuggestion, tidyUndoPatch, type TidySuggestion } from './tidy';
import { toldName } from './tidy-draft';

const scan = { id: 'a', title: 'IMG 0912', filename: 'IMG_0912.pdf', mime_type: 'application/pdf', doc_type: 'other' as const, folder_id: null, tags: [], expiry_date: null, created_at: '2026-12-01', deleted: false };
const named = { ...scan, id: 'b', title: "Mum's visa", filename: 'scan3.pdf', doc_type: 'id_personal' as const, folder_id: 'f-id', tags: ['mum'], expiry_date: '2028-01-01' };
const rego: TidySuggestion = { title: 'Rego renewal 2027', docType: 'vehicle', folderId: null, newFolder: 'Car', expiryDate: '2027-03-01', tags: ['Rego'], by: 'model' };

describe('filesToTidy', () => {
  it('asks about files nobody named or filed, untidiest first, and leaves the rest', () => {
    const filed = { ...scan, id: 'c', title: 'Dog papers', filename: 'x.pdf' };
    const gone = { ...scan, id: 'd', deleted: true };
    expect(filesToTidy([named, filed, gone, scan]).files.map((d) => d.id)).toEqual(['a', 'c']);
  });

  it('caps a run and says how many there are', () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ ...scan, id: String(i) }));
    const { files, total } = filesToTidy(many);
    expect([files.length, total]).toEqual([TIDY_MAX_FILES, 50]);
  });

  it('knows a file name from a name', () => {
    expect(hasOnlyFileName(scan)).toBe(true);
    expect(hasOnlyFileName({ ...scan, title: null })).toBe(true);
    expect(hasOnlyFileName(named)).toBe(false);
  });
});

describe('tidyLines', () => {
  it('suggests every field that is empty', () => {
    expect(tidyLines(scan, rego, 'all')).toEqual([
      { field: 'title', from: 'IMG 0912', to: 'Rego renewal 2027' },
      { field: 'folder', from: null, to: { newFolder: 'Car' } },
      { field: 'docType', from: 'other', to: 'vehicle' },
      { field: 'tags', from: [], to: ['rego'] },
      { field: 'expiryDate', from: null, to: '2027-03-01' },
    ]);
  });

  it('for all files, never writes over what a person chose; for one file, offers it', () => {
    expect(tidyLines(named, rego, 'all')).toEqual([{ field: 'tags', from: ['mum'], to: ['mum', 'rego'] }]);
    expect(tidyLines(named, rego, 'one').map((l) => l.field)).toEqual(['title', 'folder', 'docType', 'tags', 'expiryDate']);
  });

  it('has nothing to say when all is as suggested, or the rules only know the file name', () => {
    expect(tidyLines(scan, { ...rego, title: 'IMG 0912', docType: 'other', newFolder: null, expiryDate: null, tags: [] }, 'one')).toEqual([]);
    expect(tidyLines(named, { ...rego, title: 'scan3', docType: 'other', newFolder: null, expiryDate: null, tags: [], by: 'rules' }, 'one')).toEqual([]);
  });

  it('becomes a row change, without the folder when it could not be made', () => {
    const lines = tidyLines(scan, rego, 'all');
    expect(tidyPatch(lines, () => 'f-car')).toEqual({ title: 'Rego renewal 2027', folder_id: 'f-car', doc_type: 'vehicle', tags: ['rego'], expiry_date: '2027-03-01' });
    expect(tidyPatch(lines, () => null)).not.toHaveProperty('folder_id');
  });
});

describe('tidyUndoPatch', () => {
  const wrote = { title: 'Rego renewal 2027', tags: ['rego'], folder_id: 'f-car' };

  it('puts back what the tidy wrote', () => {
    expect(tidyUndoPatch(scan, wrote, { ...scan, ...wrote })).toEqual({ title: 'IMG 0912', tags: [], folder_id: null });
  });

  it('keeps a change made since', () => {
    expect(tidyUndoPatch(scan, wrote, { ...scan, ...wrote, title: 'My name for it' })).toEqual({ tags: [], folder_id: null });
  });
});

describe('a new folder from the model', () => {
  const folders = [{ id: 'f-car', name: 'Car' }];
  const read = (r: object, mayAddFolder = true) => cleanFileReading(r, { folders, mayAddFolder });

  it('is only taken when it may, is a plain short name, and is not one the household has', () => {
    expect(read({ new_folder: 'School' })).toMatchObject({ folderId: null, newFolder: 'School' });
    expect(read({ new_folder: ' car ' })).toMatchObject({ folderId: 'f-car', newFolder: null });
    expect(read({ new_folder: 'Home / Secret\nfolder' }).newFolder).toBe('Home Secret folder');
    expect(read({ new_folder: 'x'.repeat(200) }).newFolder).toHaveLength(30);
    expect(read({ new_folder: '//' }).newFolder).toBeNull();
    expect(read({ folder_id: 'f-car', new_folder: 'School' })).toMatchObject({ folderId: 'f-car', newFolder: null });
    expect(read({ new_folder: 'School' }, false)).not.toHaveProperty('newFolder');
  });

  it('gives way to a folder that fits', () => {
    const fields = { title: 'x', docType: 'vehicle' as const, folderId: 'f-car', expiryDate: null, tags: [], reasons: {} };
    expect(tidySuggestion({ fields, summary: null, suggestions: [], by: 'model' }, 'School')).toMatchObject({ folderId: 'f-car', newFolder: null });
  });
});

describe('runTidy', () => {
  const later = (ms = 0) => new Promise((r) => setTimeout(r, ms));

  it('asks a few at a time, hands answers over as they come and goes on past a failure', async () => {
    let open = 0;
    let most = 0;
    const got: string[] = [];
    const out = await runTidy({
      files: ['1', '2', '3', '4', '5'],
      atOnce: 2,
      ask: async (f) => {
        most = Math.max(most, ++open);
        await later();
        open--;
        if (f === '2') throw new Error('offline');
        return rego;
      },
      onAnswer: (f, s) => void got.push(`${f}${s ? '' : '!'}`),
    });
    expect(most).toBe(2);
    expect(got.sort()).toEqual(['1', '2!', '3', '4', '5']);
    expect(out).toEqual({ asked: 5, failed: 1 });
  });

  it('tells later files the new folders so far, and spells one folder one way', async () => {
    const ask = vi.fn(async (f: string) => ({ ...rego, newFolder: f === '1' ? 'Car' : 'car' }));
    const folders: (string | null)[] = [];
    await runTidy({ files: ['1', '2'], atOnce: 1, ask, onAnswer: (_, s) => void folders.push(s!.newFolder) });
    expect(ask).toHaveBeenLastCalledWith('2', ['Car']);
    expect(folders).toEqual(['Car', 'Car']);
  });

  it('stops when the person stops it, and drops an answer that comes after', async () => {
    const stop = new AbortController();
    const onAnswer = vi.fn();
    const ask = vi.fn(async () => {
      stop.abort();
      return rego;
    });
    await runTidy({ files: ['1', '2', '3'], atOnce: 1, ask, onAnswer, signal: stop.signal });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(onAnswer).not.toHaveBeenCalled();
  });
});

describe('told in words', () => {
  it.each([
    ['call it Mazda rego', 'Mazda rego'],
    ['Rename to "school letter".', 'School letter'],
    ['please name it rates 2026', 'Rates 2026'],
    ['call it Mazda rego and put it in Car', null],
    ['this is for the car', null],
  ])('%s', (words, name) => expect(toldName(words)).toBe(name));
});

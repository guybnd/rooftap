import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answeredPatch,
  closeFiled,
  filedBatch$,
  filedChips,
  filedTitle,
  filedWasUndone,
  markFiledRead,
  markFiledUndone,
  takenReminders,
  openSuggestions,
  plainFiled,
  showFiled,
  undoPatch,
  suggestionLine,
} from './filed-card';

const folders = [{ id: 'f-ins', name: 'Insurance' }];
const suggestions = [
  { kind: 'link', label: 'Link to AAMI Home', date: null, amount: null, target: 'AAMI Home' },
  { kind: 'reminder', label: 'Remind you 30 days before it renews', date: '2027-09-27', amount: null, target: null },
  { kind: 'reminder', label: 'Remind you sometime', date: null, amount: null, target: null },
];

beforeEach(() => closeFiled());

describe('filedChips', () => {
  it("shows the mock's chips in order: type, folder, expiry, tags", () => {
    const chips = filedChips({ doc_type: 'insurance', folder_id: 'f-ins', expiry_date: '2027-10-27', tags: ['insurance'] }, folders);
    expect(chips.map((c) => c.kind)).toEqual(['type', 'folder', 'expiry', 'tag']);
    expect(chips[0].label).toBe('Insurance');
    expect(chips[1].label).toBe('Insurance folder');
    expect(chips[2].label).toMatch(/^Expires .*2027/);
    expect(chips.every((c) => c.set)).toBe(true);
  });

  it('offers to set a type and folder the rules could not guess', () => {
    const chips = filedChips({ doc_type: 'other', folder_id: null, expiry_date: null, tags: [] }, folders);
    expect(chips).toEqual([
      { kind: 'type', label: 'Type', set: false },
      { kind: 'folder', label: 'Folder', set: false },
    ]);
  });
});

describe('suggestions', () => {
  const row = { metadata: { read: { suggestions } } };

  it('lists the reminders the card can do, with their place in the saved list', () => {
    expect(openSuggestions(row).map((s) => s.index)).toEqual([1]);
  });

  it('a taken or dismissed suggestion stays answered, and the rest of metadata stays', () => {
    const patched = { metadata: { other: 1, ...answeredPatch(row, [1]).metadata } };
    expect(openSuggestions(patched)).toEqual([]);
    expect(patched.metadata.other).toBe(1);
  });

  it('knows which reminders were taken, for Undo', () => {
    expect(takenReminders({ metadata: { read: { suggestions, answered: [0, 1] } } })).toEqual([1]);
  });

  it('a file with no read has none', () => {
    expect(openSuggestions({ metadata: {} })).toEqual([]);
  });
});

describe('the card', () => {
  const doc = { id: 'd1', filename: 'AAMI Home New Policy Details.pdf', mime_type: 'application/pdf' };

  it('opens with every file still being read, and counts them', () => {
    showFiled('g1', [plainFiled(doc, null), plainFiled({ ...doc, id: 'd2' }, null)]);
    expect(filedBatch$.peek()?.files).toHaveLength(2);
    markFiledRead('d1');
    expect(filedBatch$.peek()?.files.filter((f) => f.reading)).toHaveLength(1);
    expect(filedTitle(2, 1)).toBe('Reading 1 of 2 files');
    expect(filedTitle(1, 0)).toBe('Filed 1 file');
  });

  it("a drop in another household replaces the card, never joins it", () => {
    showFiled('g1', [plainFiled(doc, null)]);
    showFiled('g2', [plainFiled({ ...doc, id: 'd2' }, null)]);
    expect(filedBatch$.peek()).toMatchObject({ groupId: 'g2', files: [{ docId: 'd2' }] });
  });

  it('a second drop lands on top of the open card instead of replacing it', () => {
    showFiled('g1', [plainFiled(doc, null)]);
    showFiled('g1', [plainFiled({ ...doc, id: 'd2' }, null)]);
    expect(filedBatch$.peek()?.files.map((f) => f.docId)).toEqual(['d2', 'd1']);
  });

  it('Undo puts a file back as it came in, and late reads leave it alone', () => {
    const file = plainFiled(doc, 'f-drop');
    const patch = undoPatch(file, { metadata: { read: { suggestions }, keep: true } });
    expect(patch).toEqual({
      title: 'AAMI Home New Policy Details',
      doc_type: 'other',
      folder_id: 'f-drop',
      expiry_date: null,
      tags: [],
      metadata: { keep: true },
    });
    markFiledUndone(['d1']);
    expect(filedWasUndone('d1')).toBe(true);
  });
});

describe('reminders taken from the card', () => {
  it("are not the file's expiry reminder", async () => {
    const { documentReminderMap } = await import('./document-list-view');
    const { readReminderKey } = await import('../../reminders');
    expect(readReminderKey('d1', 0)).toBe('doc-reminder:d1:read-0');
    expect(documentReminderMap([{ id: 't-read', template_key: 'doc-reminder:d1:read-0' }, { id: 't-exp', template_key: 'doc-reminder:d1:expiry' }])).toEqual({ d1: 't-exp' });
  });

  it('go when the file is deleted, with its expiry reminder', async () => {
    const { deleteDocumentReminder } = await import('../../reminders');
    const like = vi.fn(async () => ({ error: null }));
    const supabase = { from: () => ({ delete: () => ({ eq: () => ({ like }) }) }) };
    await deleteDocumentReminder(supabase as never, 'g1', 'd1');
    expect(like).toHaveBeenCalledWith('template_key', 'doc-reminder:d1:%');
  });
});

describe('a cost suggestion names its amount', () => {
  const cost = { kind: 'cost' as const, label: 'Plumber invoice, due 8 January 2027', date: null, amount: 186.4, target: null };
  it('adds it when the words leave it out', () => {
    expect(suggestionLine(cost)).toMatch(/2027, .*186\.40/);
    expect(suggestionLine({ ...cost, label: 'Plumber invoice, $186.40' })).toBe('Plumber invoice, $186.40');
    expect(suggestionLine({ ...cost, label: 'Plumber invoice, due 08.01.2027' })).toMatch(/186\.40$/);
    expect(suggestionLine({ ...cost, label: 'Add $40 water bill', amount: 40 })).toBe('Add $40 water bill');
    expect(suggestionLine({ ...cost, label: 'Policy $1,284 a year', amount: 1284 })).toBe('Policy $1,284 a year');
    expect(suggestionLine({ ...cost, amount: null })).toBe(cost.label);
  });
});

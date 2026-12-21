import { describe, expect, it, vi } from 'vitest';
import {
  JUST_ME_ID,
  filterTasksByWho,
  assigneesKeepingPrivacy,
  assistantTaskIsPrivate,
  canTogglePrivate,
  createTaskPrivacyToggle,
  newTaskStartsPrivate,
  pickWho,
  privateTogglePatch,
  privateToggleRevert,
  reassignTaskPatch,
  whoSaveFields,
} from './private-todo';
import { matchTitleWords, stripTitleWords } from '../../item-sheet';
import { quickTaskPreview, quickTaskRow, toggleQuickPrivate } from './quick-task';
import type { HouseholdTask } from '../../types';

const ME = 'me';
const SAM = 'sam';

describe('pickWho', () => {
  it('turns Just me on with you as the owner, and off again', () => {
    const on = pickWho({ private: false, assignees: [SAM] }, JUST_ME_ID, ME, true);
    expect(on).toEqual({ private: true, assignees: [ME] });
    expect(pickWho(on, JUST_ME_ID, ME, true)).toEqual({ private: false, assignees: [ME] });
  });

  it('makes a private draft shared when a person is picked', () => {
    expect(pickWho({ private: true, assignees: [ME] }, SAM, ME, true)).toEqual({ private: false, assignees: [SAM] });
    expect(pickWho({ private: true, assignees: [ME] }, '', ME, true)).toEqual({ private: false, assignees: [] });
  });

  it('adds and takes off people on a shared draft as before', () => {
    expect(pickWho({ private: false, assignees: [ME] }, SAM, ME, true)).toEqual({ private: false, assignees: [ME, SAM] });
    expect(pickWho({ private: false, assignees: [ME] }, SAM, ME, false)).toEqual({ private: false, assignees: [SAM] });
  });
});

describe('whoSaveFields', () => {
  it('saves a private draft as yours alone', () => {
    expect(whoSaveFields({ private: true, assignees: [SAM] }, ME, true)).toEqual({ private: true, assigned_to: ME, assignees: [ME] });
  });
  it('saves a shared draft with its people', () => {
    expect(whoSaveFields({ private: false, assignees: [SAM] }, ME, false)).toEqual({ private: false, assigned_to: SAM });
  });
  it('never saves a private row with no owner', () => {
    expect(whoSaveFields({ private: true, assignees: [] }, null, true)).toMatchObject({ private: false });
  });
});

describe('the row switch', () => {
  it('makes a shared to-do yours and private', () => {
    expect(privateTogglePatch({ private: false, assigned_to: SAM }, ME, false)).toEqual({ private: true, assigned_to: ME });
  });
  it('shares a private to-do and keeps you on it', () => {
    expect(privateTogglePatch({ private: true, assigned_to: ME, assignees: [ME] }, ME, true)).toEqual({ private: false, assigned_to: ME, assignees: [ME] });
  });
  it('writes the old fields back on Undo', () => {
    expect(privateToggleRevert({ private: false, assigned_to: SAM })).toEqual({ private: false, assigned_to: SAM });
    expect(privateToggleRevert({ private: true, assigned_to: ME, assignees: [ME] })).toEqual({ private: true, assigned_to: ME, assignees: [ME] });
  });
  it('is only offered to the owner of a private to-do', () => {
    expect(canTogglePrivate({ private: true, assigned_to: SAM }, ME)).toBe(false);
    expect(canTogglePrivate({ private: true, assigned_to: ME }, ME)).toBe(true);
    expect(canTogglePrivate({ private: false, assigned_to: SAM }, ME)).toBe(true);
    expect(canTogglePrivate({ private: false, assigned_to: SAM }, null)).toBe(false);
  });

  it('shows an Undo pill that names the to-do', () => {
    const apply = vi.fn();
    const run = vi.fn();
    let message = '';
    const toggle = createTaskPrivacyToggle((o) => {
      return {
        run(row, patch) {
          message = o.message(1, row);
          run(row, patch);
          o.apply(row.id, patch);
        },
      };
    }, apply);
    const task = { id: 't1', title: 'Book dentist', private: false, assigned_to: SAM } as HouseholdTask;
    toggle(task, ME);
    expect(message).toBe('Only you can see "Book dentist"');
    expect(apply).toHaveBeenCalledWith('t1', { private: true, assigned_to: ME });
    toggle({ ...task, private: true, assigned_to: ME }, ME);
    expect(message).toBe('"Book dentist" is shared with your household');
  });
});

describe('reassigning', () => {
  it('makes a private to-do shared when it goes to someone else', () => {
    expect(assigneesKeepingPrivacy({ private: true }, [SAM], ME, false)).toEqual({ assigned_to: SAM, private: false });
    expect(assigneesKeepingPrivacy({ private: true }, [], ME, false)).toEqual({ assigned_to: null, private: false });
  });
  it('keeps it private when it stays with you', () => {
    expect(assigneesKeepingPrivacy({ private: true }, [ME], ME, false)).toEqual({ assigned_to: ME });
  });
  it('leaves a shared to-do alone', () => {
    expect(reassignTaskPatch({ private: false, assigned_to: ME } as HouseholdTask, SAM, ME)).toEqual({ assigned_to: SAM });
  });
});

describe('defaults', () => {
  it('starts new to-dos shared unless the person chose Just me on a server that has it', () => {
    expect(newTaskStartsPrivate(true, true)).toBe(true);
    expect(newTaskStartsPrivate(true, false)).toBe(false);
    expect(newTaskStartsPrivate(undefined, true)).toBe(false);
  });

  it('makes an Assistant to-do private in your own chat when it is only for you', () => {
    expect(assistantTaskIsPrivate({ asked: undefined, shared: false, assignees: undefined, userId: ME })).toBe(true);
    expect(assistantTaskIsPrivate({ asked: undefined, shared: false, assignees: [ME], userId: ME })).toBe(true);
    expect(assistantTaskIsPrivate({ asked: undefined, shared: false, assignees: [SAM], userId: ME })).toBe(false);
    expect(assistantTaskIsPrivate({ asked: undefined, shared: true, assignees: undefined, userId: ME })).toBe(false);
    expect(assistantTaskIsPrivate({ asked: true, shared: true, assignees: undefined, userId: ME })).toBe(true);
    expect(assistantTaskIsPrivate({ asked: false, shared: false, assignees: undefined, userId: ME })).toBe(false);
  });
});

describe('"just me" in a title', () => {
  const today = '2026-11-30';
  it('lights "just me" and "only me" when the sheet allows it', () => {
    const words = matchTitleWords('Call the bank tomorrow just me', { today, justMe: true });
    expect(words.map((w) => w.kind)).toEqual(['due', 'private']);
    expect(stripTitleWords('Call the bank tomorrow just me', words)).toBe('Call the bank');
    expect(matchTitleWords('Dentist, only me', { today, justMe: true }).map((w) => w.kind)).toEqual(['private']);
  });
  it('leaves the words alone elsewhere, and when kept as text', () => {
    expect(matchTitleWords('Call the bank just me', { today })).toEqual([]);
    expect(matchTitleWords('Call the bank just me', { today, justMe: true, ignore: ['just me'] })).toEqual([]);
    expect(matchTitleWords('Just meat for dinner', { today, justMe: true })).toEqual([]);
  });
});

describe('the quick add line', () => {
  const today = '2026-11-30';
  const people = [
    { id: ME, name: 'Guy' },
    { id: SAM, name: 'Sam' },
  ];
  const base = { today, userId: ME, people, privateChip: false };

  it('adds a to-do due today, for you, shared', () => {
    const p = quickTaskPreview('Bins out', base);
    expect(p).toMatchObject({ title: 'Bins out', dueDate: today, assignees: [ME], private: false, dueLabel: null });
    expect(quickTaskRow(p, { id: 't1', groupId: 'g1', many: false })).toMatchObject({ assigned_to: ME, private: false, due_date: today });
  });

  it('reads the date and "just me" out of the title', () => {
    const p = quickTaskPreview('Call the bank tomorrow just me', base);
    expect(p).toMatchObject({ title: 'Call the bank', dueDate: '2026-12-01', private: true, assignees: [ME], dueLabel: 'Tomorrow' });
  });

  it('follows the lock chip, and turns it off with the words kept as text', () => {
    expect(quickTaskPreview('Dentist', { ...base, privateChip: true }).private).toBe(true);
    const lit = quickTaskPreview('Dentist just me', base);
    const off = toggleQuickPrivate(lit);
    expect(off).toEqual({ privateChip: false, ignore: ['just me'] });
    expect(quickTaskPreview('Dentist just me', { ...base, ...off })).toMatchObject({ private: false, title: 'Dentist just me' });
    expect(toggleQuickPrivate(quickTaskPreview('Dentist', base))).toEqual({ privateChip: true, ignore: [] });
  });

  it('makes it shared when someone else is named', () => {
    expect(quickTaskPreview('Bins @sam', { ...base, privateChip: true })).toMatchObject({ private: false, assignees: [SAM] });
  });

  it('never adds a private to-do without an owner', () => {
    expect(quickTaskPreview('Dentist just me', { ...base, userId: null, privateChip: true }).private).toBe(false);
  });
});

describe('filterTasksByWho', () => {
  it('hands back the same array for All, so a memo on the result keeps it', () => {
    const tasks = [{ id: 't1', private: false }, { id: 't2', private: true }] as unknown as Parameters<typeof filterTasksByWho>[0];
    expect(filterTasksByWho(tasks, 'all', 'u1')).toBe(tasks);
    expect(filterTasksByWho(tasks, 'private', 'u1').map((t) => t.id)).toEqual(['t2']);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeCommentsSheet,
  closeCommentsSheetOnLeave,
  commentLineParts,
  commentRowAction,
  commentLinkOpener,
  commentLinkTarget,
  commentsSheetCaption,
  commentsSheetSource,
  getCommentsSheet,
  isNewComment,
  openCommentsSheet,
  subscribeCommentsSheet,
} from './comments-sheet';

afterEach(() => closeCommentsSheet());

describe('comments sheet (HOUP-892, peek A)', () => {
  it('opens one item at a time and tells its host', () => {
    const heard = vi.fn();
    const stop = subscribeCommentsSheet(heard);
    openCommentsSheet({ kind: 'task', entityId: 't1', title: 'Book the plumber' });
    expect(getCommentsSheet()?.entityId).toBe('t1');
    openCommentsSheet({ kind: 'cost', entityId: 'c1', title: 'Internet' });
    expect(getCommentsSheet()?.kind).toBe('cost');
    closeCommentsSheet();
    expect(getCommentsSheet()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(3);
    closeCommentsSheet();
    expect(heard).toHaveBeenCalledTimes(3);
    stop();
  });

  it('names the caption and the table for each kind', () => {
    expect(commentsSheetCaption('task')).toBe('To-do · Comments');
    expect(commentsSheetCaption('cost')).toBe('Cost · Comments');
    expect(commentsSheetCaption('setup')).toBe('Setup · Comments');
    expect(commentsSheetSource({ kind: 'task', entityId: 't1' })).toEqual({
      table: 'household_task_comments',
      fkColumn: 'household_task_id',
      entityId: 't1',
      itemLabel: 'to-do',
    });
    expect(commentsSheetSource({ kind: 'setup', entityId: 's1' }).table).toBe('setup_item_comments');
    expect(commentsSheetSource({ kind: 'cost', entityId: 'c1' }).fkColumn).toBe('cost_item_id');
  });

  it('marks only other people\'s comments after my last read as new', () => {
    const noa = { user_id: 'noa', created_at: '2026-12-11T09:00:00Z' };
    const mine = { user_id: 'me', created_at: '2026-12-11T09:00:00Z' };
    expect(isNewComment(noa, undefined, 'me')).toBe(false);
    expect(isNewComment(noa, null, 'me')).toBe(true);
    expect(isNewComment(mine, null, 'me')).toBe(false);
    expect(isNewComment(noa, '2026-12-11T08:00:00Z', 'me')).toBe(true);
    expect(isNewComment(noa, '2026-12-11T09:30:00Z', 'me')).toBe(false);
  });

  it('names the item and its readers for a comment push', () => {
    const own = { private: true, assigned_to: 'noa' };
    expect(commentLinkTarget('task', { id: 't1', title: 'Book the plumber', ...own }, 'cm-9')).toEqual({
      kind: 'task',
      entityId: 't1',
      title: 'Book the plumber',
      privacy: { private: true, owner: 'noa' },
      highlightId: 'cm-9',
    });
    expect(commentLinkTarget('setup', { id: 's1', name: 'Mop', ...own }, 'cm-9')).toMatchObject({ title: 'Mop', privacy: { private: true, owner: 'noa' } });
    expect(commentLinkTarget('cost', { id: 'c1', name: 'Internet' }, 'cm-9')).toMatchObject({ title: 'Internet', privacy: undefined });
  });

  it('builds the row line from the newest comment (badge B)', () => {
    const profiles = { noa: { name: 'Noa', email: 'noa@x.io' }, mia: { name: null, email: 'mia@x.io' } };
    expect(commentLineParts({ count: 0, latest: null }, 'me', profiles)).toBeNull();
    expect(commentLineParts({ count: 2, latest: { user_id: 'noa', content: 'Monday works' } }, 'me', profiles)).toEqual({ name: 'Noa', text: 'Monday works', more: 1, unread: false });
    expect(commentLineParts({ count: 1, latest: { user_id: 'me', content: 'Hi' } }, 'me', profiles)?.name).toBe('You');
    expect(commentLineParts({ count: 1, latest: { user_id: 'mia', content: 'Hi' } }, 'me', profiles)?.name).toBe('mia');
  });

  it('names the newest unread comment by others, so my own reply never shows pink', () => {
    const line = commentLineParts(
      { count: 3, latest: { user_id: 'me', content: 'On it' } },
      'me',
      { noa: { name: 'Noa', email: 'noa@x.io' } },
      { lastUserId: 'noa', lastContent: 'Can you call them?' }
    );
    expect(line).toEqual({ name: 'Noa', text: 'Can you call them?', more: 2, unread: true });
  });
});

describe('commentRowAction (HOUP-895, add B)', () => {
  it('sits right under Mark done, in the pink of the mock', async () => {
    const { arrangeRowActions } = await import('./row-actions');
    const run = () => {};
    const groups = arrangeRowActions([
      { id: 'edit', label: 'Edit details', group: 'edit', run },
      { id: 'due', label: 'Due', group: 'set', options: [{ id: 't', label: 'Today', run }] },
      { id: 'done', label: 'Mark done', group: 'state', run },
      commentRowAction(0, run),
    ]);
    expect(groups[0].map((a) => a.label)).toEqual(['Mark done', 'Add a comment']);
    expect(groups[0][1].accent).toBe('rgba(255, 122, 184, 0.28)');
    expect(commentRowAction(3, run)).toMatchObject({ label: 'Comments', value: '3' });
  });
});

describe('commentLinkOpener', () => {
  it('opens the comments of the item a link names, once that item is here', () => {
    expect(commentLinkOpener('task', [], 't1').ready()).toBe(false);
    expect(commentLinkOpener('task', [{ id: 't1' }], null).ready()).toBe(false);
    const link = commentLinkOpener('task', [{ id: 't1', title: 'Paint' }], 't1');
    expect(link.ready()).toBe(true);
    link.open('cm-1');
    expect(getCommentsSheet()).toMatchObject({ entityId: 't1', title: 'Paint', highlightId: 'cm-1' });
    closeCommentsSheet();
  });
});

describe('closeCommentsSheetOnLeave (HOUP-918)', () => {
  it('closes a sheet left open when you move page', () => {
    const t = { kind: 'task' as const, entityId: 'leave-1', title: 'Paint' };
    openCommentsSheet(t);
    closeCommentsSheetOnLeave(getCommentsSheet(), '/home');
    expect(getCommentsSheet()).toBeNull();
  });

  it('keeps a sheet a push opened while the move to its page lands', () => {
    openCommentsSheet(commentLinkTarget('task', { id: 'leave-2', title: 'Paint' }, 'c-leave'));
    closeCommentsSheetOnLeave(getCommentsSheet(), '/tasks');
    expect(getCommentsSheet()?.highlightId).toBe('c-leave');
    // Leaving To-dos afterwards closes it as usual.
    closeCommentsSheetOnLeave(getCommentsSheet(), '/home');
    expect(getCommentsSheet()).toBeNull();
  });

  it('leaves a newer sheet alone', () => {
    const old = { kind: 'task' as const, entityId: 'leave-3', title: 'Old' };
    openCommentsSheet(old);
    openCommentsSheet({ kind: 'task', entityId: 'leave-4', title: 'New' });
    closeCommentsSheetOnLeave(old, '/home');
    expect(getCommentsSheet()?.entityId).toBe('leave-4');
    closeCommentsSheet();
  });
});

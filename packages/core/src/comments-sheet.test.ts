import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeCommentsSheet,
  openCommentsSheetForPush,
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

  it('opens a push link once, so a row that mounts again does not reopen it', () => {
    const t = { kind: 'task' as const, entityId: 't1', title: 'Book the plumber', highlightId: 'cm-9' };
    openCommentsSheetForPush(t);
    expect(getCommentsSheet()?.highlightId).toBe('cm-9');
    closeCommentsSheet();
    openCommentsSheetForPush(t);
    expect(getCommentsSheet()).toBeNull();
  });
});

// HOUP-892 (row comments, peek A): one comments sheet over any list. A row on
// Home, To-dos, Costs or Setup calls openCommentsSheet() and the one sheet each
// app mounts (web CommentsSheetHost, phone CommentsSheetHost) shows the item's
// name, its comments and the comment box. A plain pub-sub singleton like
// dialog-store.ts, so a row or a menu item can open it with no hook plumbing.
import type { CommentItemPrivacy } from './comment-mentions';
import type { RowAction } from './row-actions';

/** The kinds of item that hold comments today, with their tables. */
export const COMMENT_KINDS = {
  task: { table: 'household_task_comments', fkColumn: 'household_task_id', noun: 'to-do', caption: 'To-do', module: 'household', path: '/tasks' },
  cost: { table: 'cost_item_comments', fkColumn: 'cost_item_id', noun: 'cost', caption: 'Cost', module: 'costs', path: '/costs' },
  setup: { table: 'setup_item_comments', fkColumn: 'setup_item_id', noun: 'item', caption: 'Setup', module: 'setup', path: '/setup' },
} as const;
export type CommentKind = keyof typeof COMMENT_KINDS;

export interface CommentsSheetTarget {
  kind: CommentKind;
  entityId: string;
  /** The item's name, the sheet's title. */
  title: string;
  /** Who can see the item, so @ offers only them. */
  privacy?: CommentItemPrivacy;
  /** A comment a push opened: it glows once the sheet shows it. */
  highlightId?: string | null;
  /** Runs after a comment is added or removed, so the row's count refreshes. */
  onChanged?: () => void;
}

/** The sheet's small line over the title: "To-do · Comments". */
export function commentsSheetCaption(kind: CommentKind): string {
  return `${COMMENT_KINDS[kind].caption} · Comments`;
}

/** The table, key column and noun for a target, as EntityComments takes them. */
export function commentsSheetSource(target: Pick<CommentsSheetTarget, 'kind' | 'entityId'>) {
  const k = COMMENT_KINDS[target.kind];
  return { table: k.table, fkColumn: k.fkColumn, entityId: target.entityId, itemLabel: k.noun };
}

let current: CommentsSheetTarget | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function openCommentsSheet(target: CommentsSheetTarget): void {
  current = target;
  emit();
}

/** A row that holds comments, as a comment push's link names it: a to-do has a title, a cost or a Setup item a name. */
export interface CommentLinkItem {
  id: string;
  title?: string;
  name?: string;
  private?: boolean | null;
  assigned_to?: string | null;
}

/** The sheet a comment push opens (`?focus=<item>&comment=<comment>`), at its comment. */
export function commentLinkTarget(kind: CommentKind, item: CommentLinkItem, commentId: string): CommentsSheetTarget {
  return {
    kind,
    entityId: item.id,
    title: item.title ?? item.name ?? '',
    // The whole household sees a cost.
    privacy: kind === 'cost' ? undefined : { private: item.private, owner: item.assigned_to },
    highlightId: commentId,
  };
}

/** Opening the comments a link points at, once its item has loaded: `focus` is the item's id from the link. */
export function commentLinkOpener(kind: CommentKind, items: readonly CommentLinkItem[], focus: string | null | undefined) {
  const item = focus ? items.find((i) => i.id === focus) : undefined;
  return {
    ready: () => !!item,
    open: (commentId: string) => {
      if (item) openCommentsSheet(commentLinkTarget(kind, item, commentId));
    },
  };
}

const changeListeners = new Set<(entityId: string) => void>();

/** A comment was added or removed: every count of that item's comments on screen reads again, whoever opened the sheet. */
export function noteCommentsChanged(entityId: string): void {
  changeListeners.forEach((listener) => listener(entityId));
}

export function subscribeCommentsChanged(listener: (entityId: string) => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

export function closeCommentsSheet(): void {
  if (!current) return;
  current = null;
  emit();
}

/**
 * Moving to another page closes a sheet left open there (HOUP-918), except a
 * push's sheet arriving on its item's own page: the phone draws a warmed tab
 * before it shows it, so the push's page opens the sheet before the move to
 * that page lands, and the move then closed the sheet the push came to show.
 * Leaving that page later closes it as usual.
 */
export function closeCommentsSheetOnLeave(shown: CommentsSheetTarget | null, pathname: string): void {
  if (!shown || current !== shown) return;
  if (shown.highlightId && pathname.split(/[?#]/)[0] === COMMENT_KINDS[shown.kind].path) return;
  closeCommentsSheet();
}

export function getCommentsSheet(): CommentsSheetTarget | null {
  return current;
}

export function subscribeCommentsSheet(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The mock's comment look (pick page peek A), shared by the web and phone
 * comment lists: new comments get a pink fill, an ink border and a "New" pill;
 * the box is a pill with a round yellow send button.
 */
export const COMMENT_LOOK = {
  pink: '#FF7AB8',
  /** A new comment's fill: the pink at 18% over the card. */
  newFillPct: 18,
  newFill: 'rgba(255, 122, 184, 0.18)',
  /** The row's comment line while unread (badge B): the pink at 22% over the card. */
  lineFillPct: 22,
  lineFill: 'rgba(255, 122, 184, 0.22)',
  /** "Add a comment" in a hold menu (add B): the pink at 28%, label bold. */
  menuFillPct: 28,
  menuFill: 'rgba(255, 122, 184, 0.28)',
  send: '#FFE566',
  sendInk: '#161616',
  cardRadius: 14,
  avatar: 20,
  box: 44,
} as const;

/** A comment is new for me when someone else wrote it after I last read the item. */
export function isNewComment(
  comment: { user_id: string; created_at: string },
  newSince: string | null | undefined,
  me: string | null | undefined
): boolean {
  if (newSince === undefined || comment.user_id === me) return false;
  if (newSince === null) return true;
  return Date.parse(comment.created_at) > Date.parse(newSince);
}

type Profiles = Record<string, { name: string | null; email: string } | undefined>;

/** Who wrote a comment, as a comment line or card names them: "You" for me. */
export function commentAuthor(userId: string, me: string | null | undefined, profiles: Profiles): string {
  if (userId === me) return 'You';
  const p = profiles[userId];
  return p?.name || p?.email?.split('@')[0] || 'Someone';
}

/**
 * The row's comment line (badge B): the newest comment, and how many more
 * there are. With unread comments by others, it names the newest of those
 * (so my own reply never shows pink) and is unread.
 */
export function commentLineParts(
  summary: { count: number; latest: { user_id: string; content: string } | null },
  me: string | null | undefined,
  profiles: Profiles,
  unread?: { lastUserId: string; lastContent: string } | null
): { name: string; text: string; more: number; unread: boolean } | null {
  if (summary.count <= 0 || !summary.latest) return null;
  const more = summary.count - 1;
  if (unread) return { name: commentAuthor(unread.lastUserId, me, profiles), text: unread.lastContent, more, unread: true };
  return { name: commentAuthor(summary.latest.user_id, me, profiles), text: summary.latest.content, more, unread: false };
}

/**
 * HOUP-895 (add B): every row's comments action, the same in every hold menu.
 * It sits in the state group, so it lands right under Mark done (or at the
 * top when a row has no main verb), in the pink of the mock.
 */
export function commentRowAction(count: number, run: () => void): RowAction {
  return {
    id: 'comments',
    label: count > 0 ? 'Comments' : 'Add a comment',
    group: 'state',
    icon: 'comment',
    value: count > 0 ? String(count) : undefined,
    accent: COMMENT_LOOK.menuFill,
    run,
  };
}

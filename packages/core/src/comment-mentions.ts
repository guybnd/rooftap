// HOUP-876: tag people in comments. Type @ in any comment box (to-dos, cost
// lines, setup items, and later policies) and pick someone who can see the
// item; the comment then names them as "@Noa", stores their id in the comment
// row's `mentions`, and they get a push that opens the item.
//
// The tag rules (what @word is being typed, how a pick goes in, which names a
// text tags) are the household chat's, in mentions.ts. This file adds who a
// comment may tag. The push applies the same reader rule again on the server
// (supabase/functions/_shared/notify-plans.ts commentReaders), and
// comment-mentions.test.ts checks the two agree.

import { compareStrings } from './sort';
import { mentionName, mentionedMembers, type MentionOption } from './mentions';

/** Whose eyes an item is for, read from its row. */
export interface CommentItemPrivacy {
  /** A Just me row. */
  private?: boolean | null;
  /** The owner of a private row: assigned_to on to-dos and setup items. */
  owner?: string | null;
}

/**
 * The people who can see an item, out of the household's members. A Just me
 * item is only for its owner, and for nobody once the owner is gone, as
 * row-level security says (20261223040000_just_me_owner_gone); anything else
 * is for the household.
 */
export function itemReaders(item: CommentItemPrivacy, members: readonly string[]): string[] {
  if (item.private) return item.owner && members.includes(item.owner) ? [item.owner] : [];
  return [...new Set(members)];
}

type Profiles = Record<string, { email?: string | null; name?: string | null } | undefined>;

/**
 * Who the @ list offers on an item: the people who can see it, never yourself,
 * one entry per first name, by name.
 */
export function taggablePeople(item: CommentItemPrivacy, profiles: Profiles, me: string | null | undefined): MentionOption[] {
  const out: MentionOption[] = [];
  const seen = new Set<string>();
  for (const id of itemReaders(item, Object.keys(profiles))) {
    if (id === me) continue;
    const name = mentionName(profiles[id]);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, kind: 'member', userId: id });
  }
  return out.sort((a, b) => compareStrings(a.name, b.name));
}

/** The line the @ list shows when nobody else can see the item. */
export const NO_ONE_TO_TAG = 'Only you can see this, so there is no one to tag.';

/** The ids a comment tags: each offered person whose @Name is in the text. */
export function commentMentions(text: string, people: readonly MentionOption[]): string[] {
  const names = new Map<string, string>();
  for (const p of people) if (p.userId) names.set(p.userId, p.name);
  return mentionedMembers(text, names);
}

/** The first names a saved comment tags, for drawing its @Name tags. */
export function mentionedNames(mentions: readonly string[] | null | undefined, profiles: Profiles): string[] {
  return (mentions ?? []).map((id) => mentionName(profiles[id])).filter((n): n is string => !!n);
}

/**
 * The look of tags and of a comment a push opened, from the pick page mock
 * (tag=A, push=A): a pink tag behind "@Noa" and on the picked row of the @
 * list, and a yellow glow on the comment for a moment. Plain rgba so both
 * the web and React Native can use them.
 */
export const MENTION_LOOK = {
  tag: 'rgba(255, 122, 184, 0.35)',
  activeRow: 'rgba(255, 122, 184, 0.35)',
  glow: 'rgba(255, 229, 102, 0.32)',
  glowRing: 'rgba(255, 229, 102, 0.55)',
  /** How long the opened comment glows before it fades. */
  glowMs: 2400,
} as const;

/** The phone's notification category and button for Reply on a tag push (push=C). */
export const COMMENT_REPLY_CATEGORY = 'comment-reply';
export const COMMENT_REPLY_ACTION = 'comment-reply';

/** What a tag push carries for its Reply button (notify-plans.ts CommentReply). */
export interface CommentReplyData {
  table: string;
  fkColumn: string;
  itemId: string;
  to: string;
  toName: string;
}

const REPLY_TABLES: Record<string, string> = {
  household_task_comments: 'household_task_id',
  cost_item_comments: 'cost_item_id',
  setup_item_comments: 'setup_item_id',
  insurance_policy_comments: 'insurance_policy_id',
};

/** The Reply details in a push's data, or null when they're missing or name a table we don't post to. */
export function commentReplyFromData(data: unknown): CommentReplyData | null {
  const reply = (data as { reply?: Partial<CommentReplyData> } | null | undefined)?.reply;
  if (!reply) return null;
  const { table, fkColumn, itemId, to, toName } = reply;
  if (typeof table !== 'string' || REPLY_TABLES[table] !== fkColumn) return null;
  if (typeof itemId !== 'string' || typeof to !== 'string' || typeof toName !== 'string') return null;
  return { table, fkColumn, itemId, to, toName };
}

/** The comment a reply posts: "@Ava <text>", tagging the writer back. Null for an empty reply. */
export function replyText(reply: CommentReplyData, typed: string | null | undefined): string | null {
  const text = (typed ?? '').trim();
  if (!text) return null;
  return `@${reply.toName} ${text}`;
}

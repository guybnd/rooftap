// Tagging people with "@Name": the rules every box that offers @ shares, the
// household chat's composer (modules/assistant/assistant-mentions.ts adds
// @Rooftap there) and the comment boxes on to-dos, costs and setup items
// (comment-mentions.ts, HOUP-876). The server reads the same tags to push
// "<who> mentioned you" / "<who> tagged you".

export interface MentionOption {
  /** What lands in the text after the `@`: `Rooftap` or a member's first name. */
  name: string;
  kind: 'rooftap' | 'member';
  /** The member's user id (members only). */
  userId?: string;
}

/** The `@word` being typed at the caret: where its `@` sits and what follows it. */
export interface MentionDraft {
  start: number;
  query: string;
}

/** How many suggestions a box shows at once. */
export const MAX_MENTION_SUGGESTIONS = 5;

/** A member's first name, the way the server names them in the household thread. */
export function mentionName(profile: { name?: string | null; email?: string | null } | null | undefined): string | null {
  const full = profile?.name?.trim() || profile?.email?.split('@')[0]?.trim() || '';
  const first = full.split(/\s+/)[0] ?? '';
  return first.replace(/[^\p{L}\p{N}_'-]/gu, '') || null;
}

/**
 * The tag being typed when the caret sits right after `@` plus letters, with
 * the `@` at the start or after a space or punctuation (so an email address
 * isn't a tag). Null when the caret isn't in one.
 */
export function mentionAt(text: string, caret: number = text.length): MentionDraft | null {
  const before = text.slice(0, Math.max(0, Math.min(caret, text.length)));
  const match = /(^|[^\p{L}\p{N}_@])@([\p{L}\p{N}_'-]{0,30})$/u.exec(before);
  if (!match) return null;
  return { start: before.length - match[2].length - 1, query: match[2] };
}

/** The options whose name starts with what was typed (any case), Rooftap first. */
export function suggestMentions(options: MentionOption[], query: string, max = MAX_MENTION_SUGGESTIONS): MentionOption[] {
  const q = query.toLowerCase();
  const hits = options.filter((o) => o.name.toLowerCase().startsWith(q));
  // A finished tag (`@Rooftap` typed in full) needs no suggestion.
  if (hits.length === 1 && hits[0].name.toLowerCase() === q) return [];
  return hits.slice(0, max);
}

/** Replaces the tag being typed with the picked one and a space; the caret goes after it. */
export function insertMention(
  text: string,
  draft: MentionDraft,
  caret: number,
  option: MentionOption
): { text: string; caret: number } {
  const end = Math.max(draft.start, Math.min(caret, text.length));
  const rest = text.slice(end);
  const tag = `@${option.name}${rest.startsWith(' ') ? '' : ' '}`;
  const next = text.slice(0, draft.start) + tag + rest;
  return { text: next, caret: draft.start + tag.length + (rest.startsWith(' ') ? 1 : 0) };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Which members a message tags by `@FirstName` (any case), from user id to first name. */
export function mentionedMembers(text: string, names: Map<string, string>): string[] {
  const out: string[] = [];
  for (const [userId, name] of names) {
    const tagName = mentionName({ name });
    if (!tagName) continue;
    const tag = new RegExp(`(^|[^\\p{L}\\p{N}_@])@${escapeRegExp(tagName)}(?![\\p{L}\\p{N}_])`, 'iu');
    if (tag.test(text)) out.push(userId);
  }
  return out;
}

export type MentionSegment = { text: string; mention: boolean };

/**
 * Text split for display: each "@Name" of the given names is its own segment,
 * so a box can draw it as a tag. Matches the way mentionedMembers reads tags.
 */
export function mentionSegments(text: string, names: readonly string[]): MentionSegment[] {
  const wanted = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length);
  if (wanted.length === 0) return [{ text, mention: false }];
  const re = new RegExp(`(^|[^\\p{L}\\p{N}_@])(@(?:${wanted.map(escapeRegExp).join('|')}))(?![\\p{L}\\p{N}_])`, 'giu');
  const out: MentionSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const start = (m.index ?? 0) + m[1].length;
    if (start > last) out.push({ text: text.slice(last, start), mention: false });
    out.push({ text: m[2], mention: true });
    last = start + m[2].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), mention: false });
  return out;
}

/** Where the caret sits after an edit turned `before` into `after`: just past the changed part. */
export function caretAfterEdit(before: string, after: string): number {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  return after.length - end;
}

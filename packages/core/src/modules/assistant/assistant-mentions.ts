// Rooftap Assistant: tagging in the household chat. Typing `@` in the
// composer offers @Rooftap (which asks the Assistant) and the other members
// by first name; the server reads the same tags to tell a tagged member
// "Guy mentioned you" instead of the plain household push. The shared tag
// rules live in core mentions.ts.

import { mentionName, type MentionOption } from '../../mentions';

export {
  MAX_MENTION_SUGGESTIONS,
  insertMention,
  mentionAt,
  mentionName,
  mentionedMembers,
  suggestMentions,
  type MentionDraft,
  type MentionOption,
} from '../../mentions';

export const ROOFTAP_MENTION: MentionOption = { name: 'Rooftap', kind: 'rooftap' };

/**
 * Who can be tagged: Rooftap first, then the other members (never the person
 * writing), one entry per name.
 */
export function mentionOptions(
  members: { user_id: string }[],
  profiles: Record<string, { name?: string | null; email?: string | null } | undefined>,
  selfId: string | null | undefined
): MentionOption[] {
  const out: MentionOption[] = [ROOFTAP_MENTION];
  const seen = new Set([ROOFTAP_MENTION.name.toLowerCase()]);
  for (const m of members) {
    if (m.user_id === selfId) continue;
    const name = mentionName(profiles[m.user_id]);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, kind: 'member', userId: m.user_id });
  }
  return out;
}


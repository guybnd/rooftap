// The Settings header's line of people (Hearth §13.12): first names, the
// current person as "you", in plain words.

/** First word of a display name, or the part of an email before the @. */
export function firstName(name: string | null | undefined, email?: string | null): string {
  const n = name?.trim();
  if (n) return n.split(/\s+/)[0];
  const e = email?.split('@')[0]?.trim();
  return e || 'Someone';
}

/**
 * "You", "You and Sam", "You, Sam and Mia", "You, Sam and 3 others".
 * `names` lists the other people in the household; the current person
 * always comes first. Shows at most `max` names before folding the rest.
 */
export function householdPeopleLine(names: string[], max = 3): string {
  const all = ['You', ...names];
  if (all.length === 1) return 'Just you';
  if (all.length <= max) return `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`;
  const shown = all.slice(0, max - 1);
  const rest = all.length - shown.length;
  return `${shown.join(', ')} and ${rest} others`;
}

/** One household member found from a word, or why none was. */
export type MemberMatch = { id: string } | { error: string };

const SELF_WORDS = new Set(['me', 'myself', 'i']);

/**
 * The household member a person or the Assistant names: their user id, or
 * their name in any case ("Guy", "guy", "@Guy", "Guy Banda"). "me" is `me`
 * when given. `names` maps each member's user id to their first name.
 * An unknown or shared name is an error that lists who can be named, so the
 * caller can ask instead of guessing.
 */
export function findMember(names: ReadonlyMap<string, string>, text: string, me?: string): MemberMatch {
  const raw = text.trim().replace(/^@/, '').trim();
  if (!raw) return { error: 'Say which household member, by name.' };
  if (names.has(raw)) return { id: raw };
  const want = raw.toLowerCase();
  if (me && SELF_WORDS.has(want)) return { id: me };
  const named = (word: string) => [...names.entries()].filter(([, n]) => n.trim() !== '' && n.trim().toLowerCase() === word).map(([id]) => id);
  let hits = named(want);
  if (hits.length === 0) {
    const first = want.split(/\s+/)[0];
    if (first && first !== want) hits = named(first);
  }
  if (hits.length === 1) return { id: hits[0] };
  const everyone = [...names.values()].filter((n) => n.trim()).join(', ') || 'nobody listed';
  if (hits.length > 1)
    return {
      error: `More than one household member is called "${raw}". Ask the person which one they mean, then pass that member's user id (never show ids): ${hits.join(', ')}.`,
    };
  return { error: `No household member is called "${raw}". The household members are ${everyone}.` };
}

/** Each member's name and photo by user id, as the profiles query returns them. */
export type MemberProfiles = Record<string, { email: string; name: string | null; avatar: string | null }>;

/** A member's name for a row: "Unassigned" with nobody set, "Former member" for someone who left. */
export function memberLabel(userId: string | null, profiles: MemberProfiles): string {
  if (!userId) return 'Unassigned';
  const profile = profiles[userId];
  if (!profile) return 'Former member';
  return profile.name || profile.email || 'Member';
}

/** True when the assignee is set but no longer a member of the group. */
export function isFormerMember(userId: string | null, profiles: MemberProfiles): boolean {
  return !!userId && !profiles[userId];
}

/** Avatar URL for a user, or null to fall back to initials. */
export function memberAvatar(userId: string | null, profiles: MemberProfiles): string | null {
  if (!userId) return null;
  return profiles[userId]?.avatar ?? null;
}

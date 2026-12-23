// Signed picture links, kept on this device (HOUP-1117). A signed link stops
// working after a while, but the picture cache holds the picture under it, so
// with no connection the last link still draws it.
import { keepEntries, keptEntries, readOrKept } from './kept-reads';
import { isReachable } from './reach';

/** A link asked for this recently still opens. */
const RECENT_MS = 30 * 60_000;
const signedAt = new Map<string, number>();

/**
 * Links for these files, by path. `sign` asks for them and leaves out a path
 * it got no link for; such a path keeps its last link. Out of reach the kept
 * links come at once.
 */
export function signedOrKept(key: string, asked: readonly string[], sign: () => Promise<Map<string, string>>): Promise<Map<string, string>> {
  const held = (): Map<string, string> => new Map(Object.entries(keptEntries<string>(key, asked)));
  // No two links to one file are the same, so on a slow server each new one would count as a change and ask again.
  const recent = (path: string): boolean => Date.now() - (signedAt.get(`${key}|${path}`) ?? -Infinity) < RECENT_MS;
  if (!isReachable() && asked.every(recent)) {
    const links = held();
    if (links.size === asked.length) return Promise.resolve(links);
  }
  return readOrKept<Map<string, string>>(`${key}:${asked.join()}`, {
    held: () => {
      const links = held();
      return links.size ? links : undefined;
    },
    read: async () => {
      const signed = [...(await sign())].filter(([, url]) => url);
      for (const [path] of signed) signedAt.set(`${key}|${path}`, Date.now());
      return new Map([...held(), ...signed]);
    },
    keep: (links) => keepEntries(key, Object.fromEntries(links)),
  });
}

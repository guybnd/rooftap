// Storage path safety for the file gate. A path is only ever read from a
// database row, but a member can edit those rows, so each path is checked
// before it goes into a storage URL.
//
// A URL parser drops tabs and newlines, reads a backslash as a slash and
// "%2e" as a dot, so any of them could turn a stored path into "../" once it
// goes into a storage URL (security audit, Dec 11 2026, HOUP-845).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// eslint-disable-next-line no-control-regex
const UNSAFE_PATH_CHARS = /[\u0000-\u001f\u007f%?#\\]/;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** The path's parts when it is well formed (no "..", no empty part, no unsafe character), else null. */
export function safePathParts(path: unknown): string[] | null {
  if (typeof path !== "string" || !path || path.length > 1024 || path.startsWith("/") || UNSAFE_PATH_CHARS.test(path)) return null;
  const parts = path.split("/");
  if (parts.length < 2 || parts.some((p) => p === "" || p === "." || p === "..")) return null;
  return parts;
}

/** The group id a storage path belongs to, or null when the path is malformed. */
export function groupIdFromPath(path: unknown): string | null {
  const parts = safePathParts(path);
  return parts && isUuid(parts[0]) ? parts[0] : null;
}

/** True when a path is well formed and its first folder is this household's. */
export function pathInGroup(path: unknown, groupId: string): path is string {
  return groupIdFromPath(path) === groupId;
}

/** The same check under the name older callers use. */
export const isPathInGroup = pathInGroup;

/** A file name safe to put in a path: letters, digits, dot, dash and underscore. */
export function safeFileName(name: string): string {
  const cleaned = name.replace(/[^\w.-]/g, "_").replace(/^\.+/, "_").slice(-120);
  return cleaned || "file";
}

// Post-login destination. Only same-site paths: anything that could leave the
// site ("//host", "/\host", absolute URLs) falls back to the home page. A URL
// parser drops tabs and newlines and reads "\" as "/", so "/\t/evil.com"
// would become "//evil.com": any control character or backslash is refused.
export const NEXT_PATH_COOKIE = "rt_login_next";

const BASE = "https://same.site";

export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(next)) return "/";
  if (next.startsWith("//")) return "/";
  try {
    const url = new URL(next, BASE);
    if (url.origin !== BASE) return "/";
  } catch {
    return "/";
  }
  return next;
}

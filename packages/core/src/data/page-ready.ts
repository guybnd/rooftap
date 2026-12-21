/**
 * The one rule for when a page stops showing its loading shape (HOUP-983).
 *
 * A page is ready once its stores finished their first server pull, or once it
 * already has something to draw. Rows from the copy saved on this device draw
 * at once, and a page with no rows waits for the server, so it never claims
 * "nothing here yet" before it has asked.
 *
 * `loaded` comes from `useStoreLoaded` (or a module hook's `loaded`). Each
 * `content` is a list (ready when it has rows) or a single record (ready when
 * it is set). Pages call this instead of writing `!loaded && rows.length === 0`
 * by hand; `page-ready-gates.test.ts` fails a page that does.
 */
export function pageReady(loaded: boolean, ...content: ReadonlyArray<unknown>): boolean {
  if (loaded) return true;
  return content.some(hasContent);
}

function hasContent(value: unknown): boolean {
  if (value == null) return false;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

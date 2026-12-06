// A lit Pop sticker (the day's main button, any night button) is lime, yellow
// or another bright fill, so everything on it is lettered in ink. Callers often
// put text-primary-foreground (white) on an icon inside a Button, which could
// not be read there (Guy's Start cooking shot, Dec 6). Button recolours such an
// icon: this strips the light colour class so the ink colour prop wins.

const LIGHT_TEXT = /(^|\s)text-(primary-foreground|white|background|foreground)(?=\s|$)/g;

/** The className without its light text colour, or null when it has none (leave the child alone). */
export function inkClassName(className: unknown): string | null {
  if (typeof className !== 'string') return null;
  const stripped = className.replace(LIGHT_TEXT, ' ').replace(/\s+/g, ' ').trim();
  return stripped === className.trim() ? null : stripped;
}

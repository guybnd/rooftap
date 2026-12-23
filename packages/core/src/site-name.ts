/** A link someone typed, with https:// in front when it has no scheme. */
export function linkHref(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

/** What a link reads as: its site ("bunnings.com.au"), or the text itself when it is no link. */
export function siteName(url: string): string {
  try {
    return new URL(linkHref(url)).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

// Links the Assistant can put in a reply so the person opens an item
// straight from the chat. Tool results carry a `link` built here, and the
// prompt lists the section pages. Every route exists on web and on the phone
// (apps/web/src/lib/assistant-links.test.ts checks both file trees).

/** One item's own screen, by kind. The id is appended. */
export const ITEM_LINK_ROUTES = {
  recipe: '/recipes/',
  checklist: '/checklists/',
  watch: '/shopper/',
  scout: '/shopper/scout/',
  listing: '/apartment/',
  /** A file opens over the list: the id is its row in the documents store (storedDocumentKey). */
  document: '/documents?open=store%3A',
} as const;

export type ItemLinkKind = keyof typeof ITEM_LINK_ROUTES;

/** The module (and section, for its tile) each item kind belongs to. */
export const ITEM_LINK_MODULE: Record<ItemLinkKind, 'recipes' | 'checklists' | 'shopper' | 'search' | 'documents'> = {
  recipe: 'recipes',
  checklist: 'checklists',
  watch: 'shopper',
  scout: 'shopper',
  listing: 'search',
  document: 'documents',
};

/** The item an app route opens, or null for any other route. Longest prefix first, so a Scout run is not a watch. */
export function parseItemLink(href: string): { kind: ItemLinkKind; id: string } | null {
  const kinds = (Object.keys(ITEM_LINK_ROUTES) as ItemLinkKind[]).sort(
    (a, b) => ITEM_LINK_ROUTES[b].length - ITEM_LINK_ROUTES[a].length
  );
  const file = /^\/documents\?(?:[^#]*&)?open=store(?::|%3A)([\w-]+)(?:&|$)/i.exec(href);
  if (file) return { kind: 'document', id: file[1] };
  const path = href.split(/[?#]/)[0];
  for (const kind of kinds) {
    const prefix = ITEM_LINK_ROUTES[kind];
    if (!path.startsWith(prefix)) continue;
    const rest = path.slice(prefix.length);
    if (!rest || rest.includes('/')) continue;
    let id: string;
    try {
      id = decodeURIComponent(rest);
    } catch {
      return null;
    }
    // /shopper/scout is the Scout list, not a watch called "scout".
    if (kind === 'watch' && id === 'scout') return null;
    return { kind, id };
  }
  return null;
}

/** The route that opens one item, e.g. `/recipes/<id>`. */
export function itemLink(kind: ItemLinkKind, id: string): string {
  return `${ITEM_LINK_ROUTES[kind]}${encodeURIComponent(id)}`;
}

/**
 * The route that opens an item living in a section's list (a to-do, a grocery,
 * a cost line, an event): the section, scrolled to the item, which flashes once
 * (`?focus=<id>`). Each such screen reads the param on web and on the phone.
 */
export const FOCUS_SECTIONS = {
  task: '/tasks',
  grocery: '/groceries',
  cost: '/costs',
  event: '/calendar',
  care: '/setup?view=care',
  setup: '/setup',
  occasion: '/occasions',
  perk: '/rewards',
} as const;

export type FocusKind = keyof typeof FOCUS_SECTIONS;

export function focusLink(kind: FocusKind, id: string): string {
  const base = FOCUS_SECTIONS[kind];
  return `${base}${base.includes('?') ? '&' : '?'}focus=${encodeURIComponent(id)}`;
}

/** The route that opens an event: the calendar on its day, scrolled to it. */
export function eventLink(id: string, date: string): string {
  return `/calendar?date=${encodeURIComponent(date)}&focus=${encodeURIComponent(id)}`;
}

/** The item id a route asks a screen to scroll to (`?focus=<id>`), or null. */
export function focusParam(search: string | null | undefined): string | null {
  if (!search) return null;
  const m = /[?&]focus=([^&#]+)/.exec(search.startsWith('?') || search.startsWith('&') ? search : `?${search}`);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]) || null;
  } catch {
    return null;
  }
}

/** Section pages the Assistant may link when an item has no screen of its own. */
export const SECTION_LINKS: { label: string; href: string }[] = [
  { label: 'Tasks', href: '/tasks' },
  { label: 'Calendar', href: '/calendar' },
  { label: 'Groceries', href: '/groceries' },
  { label: 'Costs', href: '/costs' },
  { label: 'Recipes', href: '/recipes' },
  { label: 'Checklists', href: '/checklists' },
  { label: 'Shopper', href: '/shopper' },
  { label: 'Occasions', href: '/occasions' },
  { label: 'Rewards', href: '/rewards' },
  { label: 'Documents', href: '/documents' },
  { label: 'Bin night', href: '/bins' },
  { label: 'Home Setup', href: '/setup' },
  { label: 'Home Search', href: '/homesearch' },
];

/** The prompt lines on links, for channels that open in-app routes. */
export function linksPromptText(): string {
  return (
    '## Links\n' +
    'When a tool result has a `link`, give it as a Markdown link in your reply so the person can open the item ' +
    'straight away, for example "Saved [Cabbage salad](/recipes/<id>) to your recipes." ' +
    'That holds for the files on an item too, also when you call one by other words: "The [referral from Dr Chen](<its link>) ' +
    'is good until May." For something with no ' +
    `link of its own, you may link its section: ${SECTION_LINKS.map((s) => `[${s.label}](${s.href})`).join(', ')}. ` +
    'Never make up any other link into the app.'
  );
}

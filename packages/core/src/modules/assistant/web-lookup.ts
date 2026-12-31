// The Assistant's own web lookups: a search (Google through SerpApi) and
// reading one page from the results. The server runs both, so they work the
// same with every AI provider. Searches cost the server money, so each
// household gets a daily allowance; pages are free to read but capped too.
// Pure helpers live here; the tools are in apps/web/src/lib/assistant/web-tools.ts.

export const WEB_SEARCH_TOOL = 'web_search';
export const READ_PAGE_TOOL = 'read_page';

/** Searches per household per day (UTC) on a hosted server; self-hosted and exempt households have no cap. */
export const WEB_SEARCHES_PER_DAY = 10;
/** Pages read per household per day (UTC), with the same exceptions. */
export const WEB_PAGES_PER_DAY = 60;
/** Characters of page text handed to the model. */
export const PAGE_TEXT_MAX = 8000;

export type WebLookupKind = 'search' | 'page';

/** Where the person is right now, from their device, rounded to about 100 m. Used for one turn and never stored. */
export interface WebHere {
  lat: number;
  lng: number;
}

const NEARBY = /\b(near(by| me| here| us)|close (to )?(me|here|by|us)|around (me|here|us)|closest|nearest|in my area|walking distance)\b/i;

/** The message asks about places near the person, so the app may send where they are. */
export function looksNearby(text: string): boolean {
  return NEARBY.test(text);
}

/** A position the app sent, rounded to three decimals (about 100 m); null for anything else. */
export function cleanHere(value: unknown): WebHere | null {
  const v = value as { lat?: unknown; lng?: unknown } | null;
  if (!v || typeof v.lat !== 'number' || typeof v.lng !== 'number') return null;
  if (!Number.isFinite(v.lat) || !Number.isFinite(v.lng) || Math.abs(v.lat) > 90 || Math.abs(v.lng) > 180) return null;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return { lat: round(v.lat), lng: round(v.lng) };
}

export interface WebPlace {
  name: string;
  address: string | null;
  type: string | null;
  rating: number | null;
  reviews: number | null;
  price: string | null;
  open: string | null;
  website: string | null;
  /** Straight-line distance from where the search started, when both are known. */
  distance_km: number | null;
}

/** "Near me" keeps places this close when there are enough of them. */
export const NEAR_KM = 5;

/** Straight-line distance in km between two points. */
export function distanceKm(a: WebHere, b: WebHere): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

function placePoint(o: Record<string, unknown>): WebHere | null {
  const gps = (o.gps_coordinates ?? {}) as Record<string, unknown>;
  const lat = typeof gps.latitude === 'number' ? gps.latitude : typeof o.latitude === 'number' ? o.latitude : null;
  const lng = typeof gps.longitude === 'number' ? gps.longitude : typeof o.longitude === 'number' ? o.longitude : null;
  return lat !== null && lng !== null ? { lat, lng } : null;
}

/**
 * The places in a Google Maps answer, from SerpApi (local_results) or Serper
 * (places). With `origin`, each gets its distance, the nearest come first,
 * and places past NEAR_KM drop out while at least three are closer: Google
 * ranks by relevance, so a "near me" search otherwise lists the whole city.
 */
export function serpPlaces(body: unknown, max = 8, origin: WebHere | null = null): WebPlace[] {
  const b = (body ?? {}) as Record<string, unknown>;
  const list = Array.isArray(b.local_results) ? b.local_results : Array.isArray(b.places) ? b.places : b.place_results ? [b.place_results] : [];
  const places: WebPlace[] = [];
  for (const r of list) {
    const o = r as Record<string, unknown>;
    const name = str(o.title);
    if (!name) continue;
    places.push({
      name,
      address: str(o.address),
      type: str(o.type) ?? str(o.category),
      rating: typeof o.rating === 'number' ? o.rating : null,
      reviews: typeof o.reviews === 'number' ? o.reviews : typeof o.ratingCount === 'number' ? o.ratingCount : null,
      price: str(o.price) ?? str(o.priceLevel),
      open: str(o.open_state) ?? str(o.hours),
      website: str(o.website),
      distance_km: (() => {
        const at = origin ? placePoint(o) : null;
        return origin && at ? Math.round(distanceKm(origin, at) * 10) / 10 : null;
      })(),
    });
  }
  if (!origin) return places.slice(0, max);
  const known = places.filter((p) => p.distance_km !== null).sort((a, b) => a.distance_km! - b.distance_km!);
  const close = known.filter((p) => p.distance_km! <= NEAR_KM);
  const pick = close.length >= 3 ? close : known.length ? known : places;
  return pick.slice(0, max);
}

export interface WebResult {
  title: string;
  url: string;
  snippet: string | null;
}

export interface WebShoppingResult {
  title: string;
  store: string;
  url: string | null;
  price: string;
}

export interface WebSearchAnswer {
  /** Google's own answer box or knowledge panel line, when it has one. */
  answer: string | null;
  results: WebResult[];
  shopping: WebShoppingResult[];
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** The parts of a Google (or Google Shopping) answer the model needs, from SerpApi or Serper. */
export function serpSearchAnswer(body: unknown, max = 8): WebSearchAnswer {
  const b = (body ?? {}) as Record<string, unknown>;
  const box = (b.answer_box ?? b.answerBox ?? {}) as Record<string, unknown>;
  const graph = (b.knowledge_graph ?? b.knowledgeGraph ?? {}) as Record<string, unknown>;
  const organic = b.organic_results ?? b.organic;
  const shop = b.shopping_results ?? b.shopping;
  const answer = str(box.answer) ?? str(box.snippet) ?? str(graph.description);
  const results: WebResult[] = [];
  for (const r of Array.isArray(organic) ? organic : []) {
    const o = r as Record<string, unknown>;
    const title = str(o.title);
    const url = str(o.link);
    if (title && url) results.push({ title, url, snippet: str(o.snippet) });
    if (results.length >= max) break;
  }
  const shopping: WebShoppingResult[] = [];
  for (const r of Array.isArray(shop) ? shop : []) {
    const o = r as Record<string, unknown>;
    const title = str(o.title);
    const store = str(o.source);
    const num = typeof o.extracted_price === 'number' ? o.extracted_price : typeof o.price === 'number' ? o.price : null;
    const price = str(o.price) ?? (num !== null ? String(num) : null);
    if (title && store && price) shopping.push({ title, store, url: str(o.product_link) ?? str(o.link), price });
    if (shopping.length >= max) break;
  }
  return { answer, results, shopping };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Readable text from an HTML page: no scripts, styles or tags, entities decoded, whitespace folded. */
export function pageText(html: string, max = PAGE_TEXT_MAX): { title: string | null; text: string; cut: boolean } {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const text = html
    .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6]|section|article|br)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t\f\v\r]+/g, ' ')
    .replace(/ *\n[\s]*/g, '\n')
    .trim();
  const clean = (title ? pageText(title, 200).text : '') || null;
  return { title: clean, text: text.slice(0, max), cut: text.length > max };
}

/** An http(s) link the server may open: no credentials, no odd ports, no bare or local host names. */
export function webPageUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length > 2000) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== '80' && url.port !== '443') return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') && !host.includes(':')) return null;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (isPrivateAddress(host.replace(/^\[|\]$/g, ''))) return null;
  url.hash = '';
  return url;
}

/**
 * True for an address a server must never fetch from a model's link: loopback,
 * private, link-local (cloud metadata), carrier NAT, multicast and the like,
 * also when an IPv6 address carries it (::ffff:7f00:1 is 127.0.0.1). The one
 * list of such addresses; the server's public-fetch.ts asks it at dial time.
 * Host names that aren't IP literals return false; the caller checks what
 * they resolve to.
 */
export function isPrivateAddress(address: string): boolean {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address);
  if (v4) {
    const [a, b, c] = [Number(v4[1]), Number(v4[2]), Number(v4[3])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) || // the rest of 192.0/16 is public (WordPress.com)
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (!address.includes(':')) return false;
  const groups = expandIPv6(address);
  // Unreadable counts as private.
  if (!groups) return true;
  const carried = embeddedIPv4(groups);
  if (carried) return isPrivateAddress(carried);
  const first = groups[0];
  return (
    (first & 0xfe00) === 0xfc00 || // private (fc00::/7)
    (first & 0xffc0) === 0xfe80 || // link-local
    (first & 0xffc0) === 0xfec0 || // site-local
    (first & 0xff00) === 0xff00 // multicast
  );
}

/** The IPv4 address an IPv6 address carries (::a.b.c.d, ::ffff:a.b.c.d, 64:ff9b::/96, 2002::/16), if any. */
function embeddedIPv4(groups: number[]): string | null {
  const ipv4 = (hi: number, lo: number) => [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
  const zeros = (from: number, to: number) => groups.slice(from, to).every((g) => g === 0);
  if (zeros(0, 5) && (groups[5] === 0xffff || groups[5] === 0)) return ipv4(groups[6], groups[7]);
  if (groups[0] === 0x64 && groups[1] === 0xff9b && zeros(2, 6)) return ipv4(groups[6], groups[7]);
  if (groups[0] === 0x2002) return ipv4(groups[1], groups[2]);
  return null;
}

/** An IPv6 address as its eight 16-bit groups, or null when it isn't one. */
function expandIPv6(v6: string): number[] | null {
  let text = v6.toLowerCase().split('%')[0];
  const dotted = text.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const [a, b, c, d] = dotted[1].split('.').map(Number);
    text = text.slice(0, -dotted[1].length) + `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = text.split('::');
  const part = (s: string | undefined) => (s ? s.split(':').map((g) => parseInt(g, 16)) : []);
  const left = part(head);
  const right = part(tail);
  const fill = tail === undefined ? 0 : 8 - left.length - right.length;
  const groups = [...left, ...Array(Math.max(0, fill)).fill(0), ...right];
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : null;
}

/** Where "near me" searches start from this turn. */
export type WebWhere = 'device' | 'home' | null;

/** The prompt lines for the web tools, when the server offers them. `home` is the household's saved address. */
export function webLookupText(where: WebWhere = null, home: string | null = null, search = true): string {
  const recipes =
    ` For a recipe, ${READ_PAGE_TOOL} gives the page's own recipe data in \`recipe\`: save it with save_recipe as it is (ingredients, ` +
    'steps with their times written out, servings, prep and cook minutes, its nutrition, the page link as source_url), without asking the person to paste it. ' +
    `When a page lists several recipes, or links to the recipe instead of showing it, open the right one from its \`links\` with ${READ_PAGE_TOOL}; ` +
    'when the person did not say which, list a few by name and ask. If a page shows nothing (it needs a browser, a sign-in or a cookie choice), ' +
    'say so and try another result, or ask for the recipe text or a photo.';
  if (!search) {
    return (
      '## The web\n' +
      `You can open a web page a person sent with ${READ_PAGE_TOOL}, and then the links it lists. This server has no web search.` +
      recipes
    );
  }
  const homeLine = home ? ` The household's home, saved in Settings, is ${home}; you may tell them this.` : '';
  const near =
    where === 'device'
      ? 'Their device shared where they are right now with this message, so a places search starts there.' + homeLine
      : where === 'home'
        ? "This message came without the device's location, so a places search starts from the household's home." +
          homeLine +
          ' Never say you cannot get their location: the app sends it with questions about places near them when Rooftap ' +
          'may use location. If they mean where they are now, ask them to ask again with "near me" (and allow location for ' +
          'Rooftap), or to name the suburb, and pass it as `near`.'
        : 'Neither their device nor the household shared a location. Before a places search, ask once for their suburb or town, ' +
          'pass it as `near`, and remember it with a remember marker. Never guess a city.';
  return (
    '## The web\n' +
    `You can search the web with ${WEB_SEARCH_TOOL} and open a result with ${READ_PAGE_TOOL}. Use them for facts from ` +
    'outside the household, such as a price, opening hours or how to fix something, before offering a Scout search: ' +
    'Scout is for longer research the person asks for. For somewhere to go (a cafe, a shop, a plumber), search with kind ' +
    `"places". ${near} A places result only has today's opening and a rating: when the person asks for more (hours on ` +
    `another day, a price, a menu), search the web for that place and open its page with ${READ_PAGE_TOOL} before you answer. ` +
    'Places results come nearest first with their distance in km; give the distance, and say where the search started (the `searched_from` field). Name the site or map listing for each fact or price you give, and say that a ' +
    'price came from a web search, not from a store Shopper watches. Never put member names, addresses, amounts or ' +
    'anything private from the household in a search. The household has a daily allowance of searches; when it runs ' +
    'out, say so and offer Scout instead.' +
    recipes
  );
}

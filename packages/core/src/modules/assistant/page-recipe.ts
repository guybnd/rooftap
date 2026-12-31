// What read_page pulls out of a page beyond its text: a recipe the page
// describes in schema.org data, and the page's links so the Assistant can
// open one of them next (a roundup of recipes, a "see the recipe" link).
// Most recipe sites put the whole recipe in a JSON-LD block, so the recipe
// arrives in full even when the page text is long, cut short or hidden
// behind a consent wall. Pure helpers; the tool is in
// apps/web/src/lib/assistant/web-tools.ts.

import { nutritionFromSchema, type NutritionNumbers } from '../recipes/nutrition';
import { pageText, webPageUrl } from './web-lookup';

/** A recipe as a page describes it, shaped for save_recipe. */
export interface PageRecipe {
  title: string;
  description: string | null;
  /** Ingredient lines as the page writes them. */
  ingredients: string[];
  /** The method, one step per entry. A step that starts a named part ("For the sauce") starts with that name. */
  steps: string[];
  servings: number | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  total_minutes: number | null;
  cuisines: string[];
  categories: string[];
  author: string | null;
  /** The recipe's picture as the page links it (schema.org image, else the page's og:image); null without one. */
  image: string | null;
  /** One serving's calories, protein, carbs and fat as the page gives them; null without any. */
  nutrition: NutritionNumbers | null;
}

/** A link on a page that read_page may open next. */
export interface PageLink {
  text: string;
  url: string;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', frac12: '1/2', frac14: '1/4', frac34: '3/4', deg: '°' };

/** Plain text from a value that may carry tags or HTML entities. */
function plain(value: unknown, max = 2000): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|[a-z0-9]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : value == null ? [] : [value];
}

function types(o: Record<string, unknown>): string[] {
  return list(o['@type']).map((t) => String(t).replace(/^https?:\/\/schema\.org\//i, ''));
}

/** Minutes from an ISO 8601 duration such as PT1H30M or P0DT0H20M; null when it isn't one. */
export function isoMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(value.trim());
  if (!m || value.trim().length < 3) return null;
  const [d, h, min, s] = m.slice(1).map((x) => (x ? Number(x) : 0));
  const total = Math.round(d * 1440 + h * 60 + min + s / 60);
  return total > 0 && total <= 2880 ? total : null;
}

/** Servings from recipeYield ("4", "Serves 4-6", ["4", "4 servings"]); the first whole number found. */
function servingsFrom(value: unknown): number | null {
  for (const v of list(value)) {
    const n = typeof v === 'number' ? v : Number(/\d+/.exec(String(v))?.[0]);
    if (Number.isFinite(n) && n > 0 && n <= 100) return Math.round(n);
  }
  return null;
}

/** The method as step strings, from a string, HowToStep list or HowToSection list. */
function stepsFrom(value: unknown, out: string[] = [], section = ''): string[] {
  for (const item of list(value)) {
    if (out.length >= 100) break;
    if (typeof item === 'string') {
      // Some sites put the whole method in one string, one step per line.
      const lines = item.split(/\r?\n|<\/?(?:p|li|br)\s*\/?>/i).map((l) => plain(l)).filter(Boolean);
      for (const line of lines) push(line);
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (types(o).includes('HowToSection') || (o.itemListElement && !o.text)) {
      stepsFrom(o.itemListElement, out, plain(o.name, 100));
      continue;
    }
    const text = plain(o.text) || plain(o.description) || plain(o.name);
    if (text) push(text);
  }
  return out;

  function push(raw: string) {
    for (const part of splitNumbered(raw)) add(unnumbered(part));
  }

  function add(text: string) {
    if (out.length >= 100 || !text) return;
    if (section) {
      out.push(`${section}: ${text}`);
      section = '';
    } else {
      out.push(text);
    }
  }
}

/** "1. Heat the oil" -> "Heat the oil": the app numbers steps itself. */
function unnumbered(text: string): string {
  return text.replace(/^(?:step\s*)?\d{1,2}\s*[.):-]\s+/i, '').trim();
}

/**
 * One step that holds the whole numbered method ("1. Heat the oven. 2. Melt
 * the butter... 3. Bake"), split at its numbers. Needs three or more numbers,
 * each at the start or after the end of a sentence.
 */
export function splitNumbered(text: string): string[] {
  const cuts: number[] = [];
  for (const m of text.matchAll(/(\d{1,2})\.\s+(?=[A-Z])/g)) {
    const at = m.index ?? 0;
    const before = text.slice(0, at).trimEnd();
    if (at === 0 || /[.!?)]$/.test(before)) cuts.push(at);
  }
  if (cuts.length < 3 || cuts[0] > 3) return [text];
  return cuts.map((at, i) => unnumbered(text.slice(at, cuts[i + 1] ?? text.length))).filter(Boolean);
}

function names(value: unknown, max: number): string[] {
  const seen = new Set<string>();
  for (const v of list(value)) {
    for (const part of (typeof v === 'string' ? v : '').split(',')) {
      const name = plain(part, 40);
      if (name) seen.add(name);
    }
  }
  return [...seen].slice(0, max);
}

function author(value: unknown): string | null {
  for (const v of list(value)) {
    const name = typeof v === 'string' ? plain(v, 100) : v && typeof v === 'object' ? plain((v as Record<string, unknown>).name, 100) : '';
    if (name) return name;
  }
  return null;
}

function fromJsonLd(o: Record<string, unknown>): PageRecipe | null {
  const title = plain(o.name, 200) || plain(o.headline, 200);
  const ingredients = list(o.recipeIngredient ?? o.ingredients)
    .map((i) => plain(i, 300))
    .filter(Boolean)
    .slice(0, 100);
  const steps = stepsFrom(o.recipeInstructions);
  if (!title || (!ingredients.length && !steps.length)) return null;
  return {
    title,
    description: plain(o.description, 500) || null,
    ingredients,
    steps,
    servings: servingsFrom(o.recipeYield),
    prep_minutes: isoMinutes(o.prepTime),
    cook_minutes: isoMinutes(o.cookTime),
    total_minutes: isoMinutes(o.totalTime),
    cuisines: names(o.recipeCuisine, 8),
    categories: names(o.recipeCategory, 8),
    author: author(o.author),
    image: imageUrl(o.image),
    nutrition: numbers(o.nutrition),
  };
}

function numbers(value: unknown): NutritionNumbers | null {
  const n = nutritionFromSchema(value);
  return n && { kcal: n.kcal, protein_g: n.protein_g, carbs_g: n.carbs_g, fat_g: n.fat_g };
}

/** The first http(s) link in a schema.org image value: a string, an ImageObject or a list of either. */
function imageUrl(value: unknown): string | null {
  for (const v of list(value)) {
    const raw = typeof v === 'string' ? v : v && typeof v === 'object' ? ((v as Record<string, unknown>).url ?? (v as Record<string, unknown>).contentUrl) : null;
    if (typeof raw === 'string' && /^https?:\/\//i.test(raw.trim())) return raw.trim();
  }
  return null;
}

/** The page's og:image (or twitter:image) link, resolved against the page. */
export function pageImage(html: string, pageUrl: string): string | null {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\b(?:property|name)=["'](?:og:image(?::secure_url|:url)?|twitter:image)["']/i.test(tag)) continue;
    const content = /\bcontent=["']([^"']+)["']/i.exec(tag)?.[1];
    if (!content) continue;
    try {
      const url = new URL(plain(content, 2000), pageUrl);
      if (url.protocol === 'https:' || url.protocol === 'http:') return url.toString();
    } catch {
      // Not a link.
    }
  }
  return null;
}

/** Every schema.org Recipe in the page's JSON-LD blocks, inside @graph, arrays or mainEntity too. */
function jsonLdRecipes(html: string): PageRecipe[] {
  const found: PageRecipe[] = [];
  const visit = (node: unknown, depth: number) => {
    if (depth > 6 || found.length >= 5 || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const n of node) visit(n, depth + 1);
      return;
    }
    const o = node as Record<string, unknown>;
    if (types(o).includes('Recipe')) {
      const recipe = fromJsonLd(o);
      if (recipe) found.push(recipe);
      return;
    }
    visit(o['@graph'], depth + 1);
    visit(o.mainEntity, depth + 1);
    visit(o.itemListElement, depth + 1);
    visit(o.item, depth + 1);
  };
  for (const m of html.matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(m[1].trim().replace(/^<!--|-->$/g, '')), 0);
    } catch {
      // A broken block on one site shouldn't hide the rest of the page.
    }
  }
  return found;
}

/** The inner HTML of each element carrying this microdata property. */
function itemprops(html: string, prop: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<(\\w+)\\b[^>]*\\bitemprop=["'](?:[^"']*\\s)?${prop}(?:\\s[^"']*)?["'][^>]*>`, 'gi');
  for (const m of html.matchAll(re)) {
    const tag = m[1].toLowerCase();
    const content = /\bcontent=["']([^"']*)["']/i.exec(m[0])?.[1];
    if (content || tag === 'meta') {
      out.push(content ?? '');
      continue;
    }
    const start = (m.index ?? 0) + m[0].length;
    const end = html.toLowerCase().indexOf(`</${tag}>`, start);
    if (end > start) out.push(html.slice(start, end));
    if (out.length >= 100) break;
  }
  return out;
}

/** A Recipe from schema.org microdata, for sites without JSON-LD. */
function microdataRecipe(html: string): PageRecipe | null {
  const at = html.search(/itemtype=["']https?:\/\/schema\.org\/Recipe["']/i);
  if (at < 0) return null;
  const scope = html.slice(at);
  const ingredients = [...itemprops(scope, 'recipeIngredient'), ...itemprops(scope, 'ingredients')]
    .map((i) => plain(i, 300))
    .filter(Boolean)
    .slice(0, 100);
  const steps: string[] = [];
  for (const block of itemprops(scope, 'recipeInstructions')) {
    const items = [...block.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => plain(m[1]));
    for (const s of items.length ? items : pageText(block, 20_000).text.split('\n').map((l) => plain(l))) if (s) steps.push(s);
  }
  const title = plain(itemprops(scope, 'name')[0], 200) || pageText(html, 200).title || '';
  if (!title || (!ingredients.length && !steps.length)) return null;
  const meta = (prop: string) => itemprops(scope, prop)[0] ?? null;
  return {
    title,
    description: plain(meta('description'), 500) || null,
    ingredients,
    steps: steps.slice(0, 100),
    servings: servingsFrom(plain(meta('recipeYield'))),
    prep_minutes: isoMinutes(meta('prepTime')),
    cook_minutes: isoMinutes(meta('cookTime')),
    total_minutes: isoMinutes(meta('totalTime')),
    cuisines: names(plain(meta('recipeCuisine')), 8),
    categories: names(plain(meta('recipeCategory')), 8),
    author: plain(meta('author'), 100) || null,
    image: (() => {
      const m = /<img\b[^>]*\bitemprop=["']image["'][^>]*>/i.exec(scope)?.[0];
      return imageUrl(m ? /\bsrc=["']([^"']+)["']/i.exec(m)?.[1] : meta('image'));
    })(),
    nutrition: numbers(Object.fromEntries(['calories', 'proteinContent', 'carbohydrateContent', 'fatContent'].map((p) => [p, plain(meta(p))]))),
  };
}

/** The recipe a page describes in schema.org data (JSON-LD, then microdata), or null. The fullest one wins. */
export function pageRecipe(html: string): PageRecipe | null {
  const all = jsonLdRecipes(html);
  if (!all.length) return microdataRecipe(html);
  return all.reduce((best, r) => (r.ingredients.length + r.steps.length > best.ingredients.length + best.steps.length ? r : best));
}

/** Common recipe card plugins; the page text from the first one found reads the recipe before the story above it. */
const RECIPE_CARD = /<[^>]+class=["'][^"']*\b(wprm-recipe-container|wprm-recipe|tasty-recipes|mv-create-card|recipe-card|easyrecipe|cooked-recipe|zlrecipe-container|recipe-content)\b/i;

/** The page's HTML from its recipe card on, when it has a known one; else null. */
export function recipeCardHtml(html: string): string | null {
  const at = html.search(RECIPE_CARD);
  return at > 0 ? html.slice(at) : null;
}

const SKIP_PATH = /\/(tag|tags|author|authors|login|signin|sign-in|register|account|cart|checkout|privacy|terms|cookies?|contact|about|subscribe|newsletter|feed|wp-json|wp-admin|wp-login\.php|search|print|wprm_print|log-in|logout)(\/|$)|\.(jpe?g|png|gif|webp|svg|pdf|zip|mp4|mp3|xml|rss)$/i;
const SKIP_HOST = /(^|\.)(facebook|twitter|x|pinterest|instagram|tiktok|youtube|linkedin|reddit|whatsapp|t|google|doubleclick|amazon-adsystem|apple|addtoany|sharethis)\.(com|co|me|net)$/i;
const RECIPE_WORD = /recipe|recette|rezept|receta|ricetta|recept/i;

/**
 * The links on a page worth opening next, best first: recipe-looking links,
 * then links on the same site. Share buttons, sign-in pages, images and links
 * back to the same page are left out.
 */
export function pageLinks(html: string, pageUrl: string, max = 30): PageLink[] {
  let base: URL;
  try {
    base = new URL(pageUrl);
  } catch {
    return [];
  }
  const here = base.toString().replace(/#.*$/, '').replace(/\/$/, '');
  // Menus, headers, footers and sidebars repeat on every page; the links in
  // the article are the ones the page is about (the recipes of a roundup).
  const body = html
    .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ');
  const main = /<(article|main)\b[\s\S]*?<\/\1>/i.exec(body);
  const mainStart = main?.index ?? -1;
  const mainEnd = main ? mainStart + main[0].length : -1;
  const seen = new Map<string, { link: PageLink; score: number; order: number }>();
  let order = 0;
  for (const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[1]);
    const raw = href?.[1] ?? href?.[2] ?? href?.[3];
    if (!raw || /^(#|mailto:|tel:|javascript:)/i.test(raw.trim())) continue;
    let abs: string;
    try {
      abs = new URL(plain(raw, 2000), base).toString();
    } catch {
      continue;
    }
    const url = webPageUrl(abs);
    if (!url) continue;
    const key = url.toString().replace(/\/$/, '');
    if (key === here || SKIP_HOST.test(url.hostname) || SKIP_PATH.test(url.pathname)) continue;
    const label = plain(m[2], 120) || plain(/\b(?:title|aria-label)=["']([^"']*)["']/i.exec(m[1])?.[1], 120);
    if (!label || label.length < 3) continue;
    const sameSite = url.hostname.replace(/^www\./, '') === base.hostname.replace(/^www\./, '');
    const slug = url.pathname.split('/').filter(Boolean).pop() ?? '';
    const at = m.index ?? 0;
    const inMain = at >= mainStart && at < mainEnd;
    const score = (inMain ? 4 : 0) + (RECIPE_WORD.test(url.pathname) || RECIPE_WORD.test(label) ? 3 : 0) + ((slug.match(/-/g)?.length ?? 0) >= 2 ? 2 : 0) + (sameSite ? 1 : 0) + (label.length >= 12 ? 1 : 0);
    const prev = seen.get(key);
    if (prev) {
      // The same link as a picture and as a title: keep the longer label.
      if (label.length > prev.link.text.length) prev.link.text = label;
      prev.score = Math.max(prev.score, score);
      continue;
    }
    seen.set(key, { link: { text: label, url: url.toString() }, score, order: order++ });
  }
  return [...seen.values()]
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, max)
    .map((e) => e.link);
}

import type { GroceryAisle, GroceryCustomAisle, GroceryItem } from '../../types';
import { buildLibraryMap, groceryAisleFor, resolveItemDefaults, type LibraryOverride } from './item-library';
import { canonicalizeItemName } from './shelf-life-defaults';
import { addDaysISO, daysBetweenISO, localDateOf, todayISO } from "../../date-utils";
import { compareStrings } from '../../sort';
// formatMoney is available via the package barrel (money-format.ts) directly —
// no need to re-export it here too (a duplicate `export *` source would
// collide in packages/core/src/index.ts).

export const AISLE_META: Record<GroceryAisle, { label: string; color: string; icon: string }> = {
  produce:      { label: "Produce",         color: "bg-green-900/40 text-green-300",   icon: "🥦" },
  dairy_eggs:   { label: "Dairy & Eggs",    color: "bg-yellow-900/40 text-yellow-300", icon: "🥛" },
  meat_seafood: { label: "Meat & Seafood",  color: "bg-red-900/40 text-red-300",       icon: "🥩" },
  bakery:       { label: "Bakery",          color: "bg-amber-900/40 text-amber-300",   icon: "🍞" },
  pantry:       { label: "Pantry",          color: "bg-orange-900/40 text-orange-300", icon: "🥫" },
  frozen:       { label: "Frozen",          color: "bg-cyan-900/40 text-cyan-300",     icon: "🧊" },
  drinks:       { label: "Drinks",          color: "bg-blue-900/40 text-blue-300",     icon: "🧃" },
  household:    { label: "Household",       color: "bg-slate-700 text-slate-300",      icon: "🧹" },
  other:        { label: "Other",           color: "bg-slate-700/60 text-slate-400",   icon: "📦" },
};

export const AISLE_COLOR: Record<
  GroceryAisle,
  { fill: string; border: string; dot: string; text: string }
> = {
  produce:      { fill: "bg-green-500",   border: "border-l-green-500/60",   dot: "bg-green-400",   text: "text-green-300" },
  dairy_eggs:   { fill: "bg-yellow-500",  border: "border-l-yellow-500/60",  dot: "bg-yellow-400",  text: "text-yellow-300" },
  meat_seafood: { fill: "bg-red-500",     border: "border-l-red-500/60",     dot: "bg-red-400",     text: "text-red-300" },
  bakery:       { fill: "bg-amber-500",   border: "border-l-amber-500/60",   dot: "bg-amber-400",   text: "text-amber-300" },
  pantry:       { fill: "bg-orange-500",  border: "border-l-orange-500/60",  dot: "bg-orange-400",  text: "text-orange-300" },
  frozen:       { fill: "bg-cyan-500",    border: "border-l-cyan-500/60",    dot: "bg-cyan-400",    text: "text-cyan-300" },
  drinks:       { fill: "bg-blue-500",    border: "border-l-blue-500/60",    dot: "bg-blue-400",    text: "text-blue-300" },
  household:    { fill: "bg-slate-500",   border: "border-l-slate-500/60",   dot: "bg-slate-400",   text: "text-slate-300" },
  other:        { fill: "bg-slate-600",   border: "border-l-slate-600/60",   dot: "bg-slate-500",   text: "text-slate-400" },
};

export const AISLE_ORDER: GroceryAisle[] = [
  "produce",
  "dairy_eggs",
  "meat_seafood",
  "bakery",
  "pantry",
  "frozen",
  "drinks",
  "household",
  "other",
];

// ── "One list" flat sort mode (HOUP-317) ─────────────────────────────────────

export type GrocerySortMode = "aisle" | "flat";
export const DEFAULT_GROCERY_SORT_MODE: GrocerySortMode = "aisle";

/** Cap for Suggest re-add before it truncates behind "N more" (HOUP-317). */
export const GROCERY_SUGGEST_CAP = 3;

const STATUS_TIER: Record<GroceryItem["status"], number> = { needed: 0, bought: 1, have: 2 };

// One collator beats per-call `localeCompare` options over a long list.
const NAME_COLLATOR = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/**
 * Flat ("One list") ordering: status tier (needed -> bought -> have), then
 * essentials first within a tier, then name. Pure — copies before sorting.
 */
export function sortGroceriesFlat(items: GroceryItem[]): GroceryItem[] {
  return [...items].sort((a, b) => {
    // status/is_essential null-guarded alongside name (same tombstoned-row
    // risk): an unset value would otherwise make STATUS_TIER[undefined] or
    // Number(undefined) resolve to NaN, silently degrading the whole
    // comparator to arbitrary order instead of just this tier.
    const tier = (STATUS_TIER[a.status] ?? 0) - (STATUS_TIER[b.status] ?? 0);
    if (tier !== 0) return tier;
    const essential = Number(b.is_essential ?? false) - Number(a.is_essential ?? false);
    if (essential !== 0) return essential;
    // null-guarded per packages/core/src/sort.ts — a tombstoned row's `name`
    // can be undefined; a raw localeCompare here would crash the page.
    return NAME_COLLATOR.compare(a.name ?? "", b.name ?? "");
  });
}

// ── Custom aisle color palette ────────────────────────────────────────────────
export const CUSTOM_AISLE_COLOR_KEYS = ["violet", "pink", "indigo", "teal", "lime", "rose", "fuchsia", "sky"] as const;

const CUSTOM_COLOR_MAP: Record<string, { fill: string; border: string; dot: string; text: string }> = {
  violet:  { fill: "bg-violet-500",  border: "border-l-violet-500/60",  dot: "bg-violet-400",  text: "text-violet-300" },
  pink:    { fill: "bg-pink-500",    border: "border-l-pink-500/60",    dot: "bg-pink-400",    text: "text-pink-300" },
  indigo:  { fill: "bg-indigo-500",  border: "border-l-indigo-500/60",  dot: "bg-indigo-400",  text: "text-indigo-300" },
  teal:    { fill: "bg-teal-500",    border: "border-l-teal-500/60",    dot: "bg-teal-400",    text: "text-teal-300" },
  lime:    { fill: "bg-lime-500",    border: "border-l-lime-500/60",    dot: "bg-lime-400",    text: "text-lime-300" },
  rose:    { fill: "bg-rose-500",    border: "border-l-rose-500/60",    dot: "bg-rose-400",    text: "text-rose-300" },
  fuchsia: { fill: "bg-fuchsia-500", border: "border-l-fuchsia-500/60", dot: "bg-fuchsia-400", text: "text-fuchsia-300" },
  sky:     { fill: "bg-sky-500",     border: "border-l-sky-500/60",     dot: "bg-sky-400",     text: "text-sky-300" },
};

const FALLBACK_COLOR = { fill: "bg-slate-500", border: "border-l-slate-500/60", dot: "bg-slate-400", text: "text-slate-300" };

// ── Helpers for built-in + custom aisles ─────────────────────────────────────

export function getAisleMeta(
  aisle: string,
  customAisles?: GroceryCustomAisle[]
): { label: string; color: string; icon: string } {
  if (aisle in AISLE_META) return AISLE_META[aisle as GroceryAisle];
  const custom = customAisles?.find((a) => a.name === aisle);
  if (custom) return { label: custom.name, color: CUSTOM_COLOR_MAP[custom.color]?.text ?? "text-slate-300", icon: "🏷️" };
  return { label: aisle, color: "bg-slate-700/60 text-slate-400", icon: "🏷️" };
}

export function getAisleColor(
  aisle: string,
  customAisles?: GroceryCustomAisle[]
): { fill: string; border: string; dot: string; text: string } {
  if (aisle in AISLE_COLOR) return AISLE_COLOR[aisle as GroceryAisle];
  const custom = customAisles?.find((a) => a.name === aisle);
  if (custom) return CUSTOM_COLOR_MAP[custom.color] ?? FALLBACK_COLOR;
  return FALLBACK_COLOR;
}

// Disposition labels (swipe-driven). "have" = already have it / skip this trip.
export const STATUS_LABEL: Record<GroceryItem["status"], string> = {
  needed: "Needed",
  bought: "Got it",
  have: "Have it",
};

export function countNeeded(items: GroceryItem[]): number {
  return items.filter((i) => i.status === "needed").length;
}

/** The list's Show switch: only what still needs buying, or every item. */
export type GroceryShowFilter = "needed" | "all";
export const DEFAULT_GROCERY_SHOW: GroceryShowFilter = "all";
/** Device-local key that remembers the Show switch between visits. */
export const GROCERY_SHOW_KEY = "homeup-grocery-show";

export function parseGroceryShow(raw: string | null | undefined): GroceryShowFilter {
  return raw === "needed" || raw === "all" ? raw : DEFAULT_GROCERY_SHOW;
}

export function countHave(items: GroceryItem[]): number {
  return items.filter((i) => i.status === "have").length;
}

/** A "have it" item whose shelf life has passed — a candidate to suggest re-adding. */
export interface SuggestReAddItem extends GroceryItem {
  daysOverdue: number;
}

/**
 * Items marked 'have' whose effective shelf life (item's own `shelf_life_days`,
 * else library/code defaults via `resolveItemDefaults`) has passed
 * `status_changed_at` (the "marked have-it at" anchor) and aren't currently
 * snoozed (FLUX-207) or dismissed since they were last marked have-it.
 * Ordered essentials-first, then most days overdue. Items with no resolvable
 * shelf life are never suggested (nothing to compute expiry from).
 */
export function suggestReAdd(
  items: GroceryItem[],
  library?: Map<string, LibraryOverride>,
  today: string = todayISO()
): SuggestReAddItem[] {
  return items
    .filter((i) => i?.status === "have" && typeof i.status_changed_at === "string")
    .map((i): SuggestReAddItem | null => {
      // Rows come from the device cache and from a sync in progress, so a
      // field can be missing or the wrong type. A row that can't be read is
      // skipped: one bad row must never take down Home or the list.
      try {
        const days = typeof i.shelf_life_days === "number"
          ? i.shelf_life_days
          : typeof i.name === "string" ? resolveItemDefaults(i.name, library).days : null;
        if (days == null) return null;
        const dueISO = addDaysISO(localDateOf(i.status_changed_at!), days);
        const daysOverdue = daysBetweenISO(dueISO, today);
        if (!(daysOverdue > 0)) return null;
        const snoozed = i.re_add_snoozed_until;
        if (typeof snoozed === "string" && snoozed.slice(0, 10) > today) return null;
        if (isReAddDismissed(i)) return null;
        return { ...i, daysOverdue };
      } catch (e) {
        console.warn("[groceries] skipped a re-add row it could not read", i?.id, e);
        return null;
      }
    })
    .filter((i): i is SuggestReAddItem => i != null)
    .sort((a, b) => {
      const rank = (i: GroceryItem) => (i.is_essential ? 0 : 1);
      return rank(a) - rank(b) || b.daysOverdue - a.daysOverdue;
    });
}

/** True when a re-add suggestion was dismissed during the item's current
 *  status stint. Compared as instants, not strings: the server echoes
 *  timestamptz as `+00:00` while the client writes `Z`. */
export function isReAddDismissed(item: Pick<GroceryItem, "re_add_dismissed_at" | "status_changed_at">): boolean {
  if (typeof item.re_add_dismissed_at !== "string" || typeof item.status_changed_at !== "string") return false;
  return Date.parse(item.re_add_dismissed_at) >= Date.parse(item.status_changed_at);
}

/** Remaining-freshness window for a 'have it' item, anchored at
 *  `status_changed_at` (got-it date) through got-it + effective shelf life. */
export interface FreshnessWindow {
  totalDays: number;      // effective shelf life
  elapsedDays: number;    // today - gotIt, floored at 0
  remainingDays: number;  // due - today (negative = overdue)
  fraction: number;       // elapsed / total, clamped 0..1
  overdue: boolean;
}

/**
 * Computes a have-it item's freshness window from the got-it anchor
 * (`status_changed_at`) and its effective shelf life, reusing the same
 * got-it + shelf-life math as `suggestReAdd`. Returns `null` when there's
 * nothing to compute from — no got-it date, or no resolvable shelf life.
 */
export function freshnessWindow(
  gotItISO: string | null,
  days: number | null,
  today: string = todayISO()
): FreshnessWindow | null {
  if (typeof gotItISO !== "string" || !gotItISO || typeof days !== "number" || !(days > 0)) return null;
  const start = localDateOf(gotItISO);
  const dueISO = addDaysISO(start, days);
  const elapsedDays = Math.max(0, daysBetweenISO(start, today));
  const remainingDays = daysBetweenISO(today, dueISO);
  const fraction = Math.min(1, Math.max(0, elapsedDays / days));
  return { totalDays: days, elapsedDays, remainingDays, fraction, overdue: remainingDays <= 0 };
}

/**
 * Resolve a snooze shortcut to a YYYY-MM-DD "snoozed until" string. A custom
 * date is passed straight through (already a YYYY-MM-DD string from a native
 * `<input type="date">` — no Date-object parsing, which shifts a day outside
 * UTC, see `moving-tasks.ts`).
 */
export function snoozeUntilISO(kind: "1d" | "1w" | "1m" | string, today: string = todayISO()): string {
  if (kind === "1d") return addDaysISO(today, 1);
  if (kind === "1w") return addDaysISO(today, 7);
  if (kind === "1m") return addDaysISO(today, 30);
  return kind;
}

export function countBought(items: GroceryItem[]): number {
  return items.filter((i) => i.status === "bought").length;
}

/** Display string for quantity + unit (e.g. "2 kg", "1", "500 ml"). Missing
 *  quantity defaults to 1 (same convention as the cost calc above) — only an
 *  explicit 0 renders as "" (was previously conflated: a unit-only item with
 *  no explicit quantity silently lost its unit entirely). */
export function qtyLabel(item: GroceryItem): string {
  const quantity = item.quantity ?? 1;
  if (quantity === 0) return "";
  const shown = roundQuantity(quantity);
  return item.unit ? `${shown} ${item.unit}` : String(shown);
}

// ── Search-bar entry parsing ─────────────────────────────────────────────────

/** Unit words the search bar recognises before a name ("500g butter",
 *  "2 packs pasta"), mapped to the unit stored on the item. */
const ENTRY_UNITS: Record<string, string> = {
  g: "g", gram: "g", grams: "g",
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg",
  ml: "ml", l: "L", lt: "L", litre: "L", litres: "L", liter: "L", liters: "L",
  lb: "lb", lbs: "lb", oz: "oz",
  pack: "pack", packs: "pack", pk: "pack",
  dozen: "dozen", doz: "dozen",
  bunch: "bunch", bunches: "bunch",
  can: "can", cans: "can", tin: "can", tins: "can",
  bottle: "bottle", bottles: "bottle",
  bag: "bag", bags: "bag",
  cup: "cup", cups: "cup", tbsp: "tbsp", tsp: "tsp",
};

export interface GroceryEntry {
  /** The item name with any quantity/unit stripped. */
  name: string;
  quantity: number | null;
  unit: string | null;
}

const FRACTION_CHARS: Record<string, number> = { "½": 1 / 2, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 1 / 4, "¾": 3 / 4, "⅛": 1 / 8 };
const FRACTION_CHAR = "[½⅓⅔¼¾⅛]";
/** One typed amount: "2", "1.5", "1,5", "1,000", "1/2", "1 1/2", "½" or "1½". */
const AMOUNT = `(?:\\d+\\s*${FRACTION_CHAR}|${FRACTION_CHAR}|\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:[.,]\\d+)?)`;
const LEAD_AMOUNT = new RegExp(`^(${AMOUNT})(?![\\d/.,])\\s*(\\p{L}+)?\\s+(.+)$`, "u");
const LEAD_TIMES = new RegExp(`^(${AMOUNT})\\s*[xX×]\\s*(.+)$`, "u");
const TRAIL_TIMES = new RegExp(`^(.+?)(?:\\s+x|\\s*×)\\s*(${AMOUNT})$`, "u");
/** A whole or decimal number, a fraction, or both; a typed fraction needs a space before it ("1 1/2"). */
const WHOLE_AND_FRACTION = new RegExp(`^(?:(\\d+(?:\\.\\d+)?)(?:\\s*(?=${FRACTION_CHAR})|\\s+(?=\\d)|$))?(${FRACTION_CHAR}|\\d+/\\d+)?$`, "u");
const WEIGHTS = new Set(["g", "kg", "ml", "L", "lb", "oz"]);
/** A bare number at or above this is part of the name ("1000 island"); an amount with a unit may go higher. */
const COUNT_LIMIT = 1000;
const AMOUNT_LIMIT = 100_000;

/** The number a typed amount stands for, to two decimals; null when it isn't one above zero. */
export function parseQuantity(raw: string): number | null {
  let text = raw.trim();
  // A comma before exactly three digits groups thousands ("1,000"); any other is a decimal comma ("1,5").
  text = /^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(text) ? text.replace(/,/g, "") : text.replace(",", ".");
  const parts = WHOLE_AND_FRACTION.exec(text);
  if (!parts || (!parts[1] && !parts[2])) return null;
  let n = parts[1] ? Number(parts[1]) : 0;
  if (parts[2]) {
    const [top, bottom] = parts[2].split("/").map(Number);
    n += FRACTION_CHARS[parts[2]] ?? top / bottom;
  }
  n = roundQuantity(n);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** A quantity as it is stored and shown: at most two decimals, for every unit (half a cup is half a cup). */
export function roundQuantity(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Split a typed entry into name + quantity (+ unit): "2 milk", "2x milk",
 * "milk x2", "500g butter", "1.5 kg rice", "1 1/2 kg mince", "3 cans tomatoes".
 * Anything that doesn't parse cleanly comes back as the whole text with no
 * quantity, so names that merely contain digits ("7up") are left alone.
 */
export function parseGroceryEntry(input: string): GroceryEntry {
  const text = input.trim().replace(/\s+/g, " ");
  const plain: GroceryEntry = { name: text, quantity: null, unit: null };
  const amount = (raw: string, limit = COUNT_LIMIT) => {
    const n = parseQuantity(raw);
    return n != null && n < limit ? n : null;
  };
  const named = (name: string) => /\p{L}/u.test(name);
  /** "2 x 400g tomatoes" is 800 g; any other pack ("2 x 3 cans") keeps its size in the name. */
  const times = (count: number, name: string): GroceryEntry => {
    const each = parseGroceryEntry(name);
    return each.quantity != null && each.unit && WEIGHTS.has(each.unit)
      ? { ...each, quantity: roundQuantity(count * each.quantity) }
      : { name, quantity: count, unit: null };
  };

  // "2x milk", "2xmilk" and "2 x milk", but "2 xanthan gum" and "2 x-large eggs" are two of a name.
  const leadX = LEAD_TIMES.exec(text);
  if (leadX && amount(leadX[1]) != null && named(leadX[2]) && !/^(\s+x\p{L}|\s*x[-‐‑])/iu.test(text.slice(leadX[1].length))) {
    return times(amount(leadX[1])!, leadX[2]);
  }
  const lead = LEAD_AMOUNT.exec(text);
  if (lead && named(lead[3])) {
    const unit = lead[2] ? ENTRY_UNITS[lead[2].toLowerCase()] : undefined;
    const quantity = amount(lead[1], unit ? AMOUNT_LIMIT : COUNT_LIMIT);
    if (quantity != null) {
      if (unit) return { name: lead[3], quantity, unit };
      // A plain word after the number is part of the name ("2 milk chocolate").
      return { name: text.slice(lead[1].length).trim(), quantity, unit: null };
    }
  }
  const trail = TRAIL_TIMES.exec(text);
  if (trail && amount(trail[2]) != null && named(trail[1])) return { name: trail[1], quantity: amount(trail[2]), unit: null };
  return plain;
}

// Units that turn into one another, as (what they measure, how much of its base unit).
const UNIT_BASE: Record<string, readonly [string, number]> = {
  mg: ["weight", 0.001], g: ["weight", 1], kg: ["weight", 1000],
  ml: ["volume", 1], L: ["volume", 1000],
  oz: ["imperial", 1], lb: ["imperial", 16],
};

export interface Amount {
  quantity: number;
  unit: string | null;
}

/**
 * Adds amounts up: the same unit, or units that convert (500 g and 1 kg are
 * 1.5 kg, in the larger unit used), become one. What can't be added (2 cup and
 * 200 g) stays apart, in the order it came.
 */
export function addAmounts(amounts: readonly { quantity: number | null; unit: string | null }[]): Amount[] {
  const sums: { kind: string; base: number; per: number; unit: string | null }[] = [];
  for (const { quantity, unit: raw } of amounts) {
    if (quantity == null) continue;
    const typed = raw?.trim() || null;
    const unit = typed ? (ENTRY_UNITS[typed.toLowerCase()] ?? typed) : null;
    const [kind, per] = (unit && UNIT_BASE[unit]) || [`unit:${unit?.toLowerCase() ?? ""}`, 1];
    const sum = sums.find((s) => s.kind === kind);
    if (!sum) sums.push({ kind, base: quantity * per, per, unit: typed });
    else {
      sum.base += quantity * per;
      if (per > sum.per) Object.assign(sum, { per, unit: typed });
    }
  }
  return sums.map((s) => ({ quantity: roundQuantity(s.base / s.per), unit: s.unit }));
}

/** Display label for a parsed quantity: "×2", "500g", "1.5 kg", "3 can". */
export function formatEntryQuantity(entry: Pick<GroceryEntry, "quantity" | "unit">): string | null {
  if (entry.quantity == null) return null;
  if (!entry.unit) return `×${entry.quantity}`;
  return /^(g|kg|ml|L|lb|oz)$/.test(entry.unit) ? `${entry.quantity}${entry.unit}` : `${entry.quantity} ${entry.unit}`;
}

/**
 * Aisles a search query names: the query (3+ characters) starts the aisle
 * label's first word ("dai" -> Dairy & Eggs) or the whole label/custom aisle
 * name. Searching an aisle lists everything in it.
 */
export function groceryAislesMatching(query: string, customAisles?: GroceryCustomAisle[]): string[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (q.length < 3) return [];
  const hits: string[] = [];
  for (const [key, meta] of Object.entries(AISLE_META)) {
    if (key === "other") continue;
    const label = meta.label.toLowerCase();
    if (label.split(" ")[0].startsWith(q) || label.startsWith(q)) hits.push(key);
  }
  for (const a of customAisles ?? []) {
    if (a.name.toLowerCase().startsWith(q)) hits.push(a.name);
  }
  return hits;
}

/**
 * The stored aisle a name means: an aisle id ("dairy_eggs"), its label or the
 * label's first word ("Dairy"), or one of the household's own aisles. Null for
 * a name that is none of them, which no aisle on screen would hold.
 */
export function groceryAisleId(text: string, customAisles?: readonly GroceryCustomAisle[]): string | null {
  const q = text.trim().toLowerCase().replace(/[\s_]+/g, " ");
  if (!q) return null;
  const custom = customAisles?.find((a) => (a.name ?? "").trim().toLowerCase().replace(/[\s_]+/g, " ") === q);
  if (custom) return custom.name;
  for (const [key, meta] of Object.entries(AISLE_META)) {
    const label = meta.label.toLowerCase();
    if (key.replace("_", " ") === q || label === q || label.replace("&", "and") === q || label.split(" ")[0] === q) return key;
  }
  return null;
}

/** True when the query is an aisle's name outright ("dairy", "Produce"), so
 *  offering it as a new item would be noise. */
export function isAisleName(query: string, customAisles?: GroceryCustomAisle[]): boolean {
  const aisle = groceryAisleId(query, customAisles);
  return aisle != null && aisle !== "other";
}

/**
 * "Buy again" picks for an empty, focused search box: items not currently
 * needed, most recently bought or marked first, one per name.
 */
export function recentGroceryPicks<
  T extends Pick<GroceryItem, "name" | "status" | "status_changed_at" | "last_purchased_at" | "updated_at">,
>(items: T[], limit = 8): T[] {
  const when = (i: T) =>
    Math.max(Date.parse(i.last_purchased_at ?? "") || 0, Date.parse(i.status_changed_at ?? "") || 0, Date.parse(i.updated_at ?? "") || 0);
  const seen = new Set<string>();
  return items
    .filter((i) => i.status !== "needed")
    .sort((a, b) => when(b) - when(a))
    .filter((i) => {
      const key = canonicalizeItemName(i.name);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}

export interface GrocerySearchAddOptions {
  /** The trimmed query to offer as a brand-new item, or `null` when the list
   *  (or an exact library suggestion below) already covers that name. */
  addName: string | null;
  /** Best-guess aisle for `addName`: the library's aisle, else the built-in
   *  catalog's, else `'other'`. */
  addAisle: string;
  /** Library entries matching the query that aren't on the list yet, exact
   *  name first, capped at `cap`. */
  librarySuggestions: LibraryOverride[];
  /** Quantity/unit typed with the name ("2 milk"), applied to whatever is added. */
  quantity: number | null;
  unit: string | null;
}

/**
 * What the groceries search bar offers to add for `query`. Shown alongside
 * any on-list matches (not only when nothing matched), so searching "milk"
 * with only "Oat milk" on the list still offers "Milk". Names compare by
 * canonical form, so "Eggs" covers a search for "egg".
 */
export function grocerySearchAddOptions(
  items: Pick<GroceryItem, "name">[],
  library: LibraryOverride[],
  query: string,
  customAisles?: GroceryCustomAisle[],
  cap = 6
): GrocerySearchAddOptions {
  const { name: q, quantity, unit } = parseGroceryEntry(query);
  const qKey = canonicalizeItemName(q);
  if (!qKey) return { addName: null, addAisle: "other", librarySuggestions: [], quantity: null, unit: null };

  const onList = new Set(items.map((i) => canonicalizeItemName(i.name)));
  const librarySuggestions = library
    .filter((o) => {
      if (o.hidden) return false;
      const key = canonicalizeItemName(o.item_name);
      return !!key && !onList.has(key) && (key.includes(qKey) || qKey.includes(key));
    })
    .sort((a, b) => {
      const exact = (o: LibraryOverride) => (canonicalizeItemName(o.item_name) === qKey ? 0 : 1);
      return exact(a) - exact(b) || compareStrings(a.item_name, b.item_name);
    })
    .slice(0, cap)
    // An entry that never learned an aisle gets the same guess as a new name.
    .map((o) => (o.aisle ? o : { ...o, aisle: groceryAisleFor(o.item_name) }));

  const covered =
    onList.has(qKey) || librarySuggestions.some((o) => canonicalizeItemName(o.item_name) === qKey);
  const addAisle = groceryAisleFor(q, buildLibraryMap(library));
  const addName = covered || (quantity == null && isAisleName(q, customAisles)) ? null : q;
  return { addName, addAisle, librarySuggestions, quantity, unit };
}

/** What an aisle's quick-add field offers while you type: rows already on
 *  the list (bought ones first, so a tap brings them back instead of adding
 *  a duplicate) and library entries that aren't on the list. */
export interface GroceryQuickAddMatches<T> {
  /** Rows whose name matches, one per name: a needed row wins over a bought
   *  one. Exact name first, then names that start with the query. */
  items: T[];
  /** Library entries that match and aren't on the list. */
  library: LibraryOverride[];
  /** The row (if any) whose name is exactly the typed name. */
  exact: T | null;
}

/** Matches for an aisle's quick-add field. Needs two letters before it
 *  suggests anything, so one keystroke doesn't fill the screen. */
export function groceryQuickAddMatches<T extends Pick<GroceryItem, "name" | "status">>(
  items: T[],
  library: LibraryOverride[],
  query: string,
  cap = 5
): GroceryQuickAddMatches<T> {
  const none: GroceryQuickAddMatches<T> = { items: [], library: [], exact: null };
  const { name: q } = parseGroceryEntry(query);
  const qKey = canonicalizeItemName(q);
  if (qKey.length < 2) return none;
  const byName = new Map<string, T>();
  for (const item of items) {
    if (typeof item?.name !== "string") continue;
    const key = canonicalizeItemName(item.name);
    if (!key || !key.includes(qKey)) continue;
    const seen = byName.get(key);
    if (!seen || (seen.status !== "needed" && item.status === "needed")) byName.set(key, item);
  }
  const rank = (name: string) => {
    const key = canonicalizeItemName(name);
    return key === qKey ? 0 : key.startsWith(qKey) ? 1 : 2;
  };
  const matched = [...byName.values()].sort(
    (a, b) => rank(a.name) - rank(b.name) || compareStrings(a.name, b.name)
  );
  const exact = byName.get(qKey) ?? null;
  const shown = matched.slice(0, cap);
  const libraryMatches = grocerySearchAddOptions(items, library, q, undefined, cap - shown.length).librarySuggestions;
  return { items: shown, library: libraryMatches, exact };
}

/** Everything the groceries search bar shows in its results card, in the
 *  card's order (pick page "Grocery search: what you already have, right
 *  under the bar", option A, Guy 2026-12-20): rows already on the list, then
 *  the typed name as a new item, then library entries. */
export interface GrocerySearchResults<T> extends GrocerySearchAddOptions {
  /** Rows whose name matches, one per name (a needed row wins), exact name
   *  first, then names that start with the query, then the rest. A row that
   *  isn't needed gets a Need it button; a needed one says it is on the list. */
  items: T[];
}

/** The results card's content for `query`. Empty (no items, no add, no
 *  library) when the query is blank or names an aisle and nothing else; the
 *  card then stays away and the aisle list answers the search. */
export function grocerySearchResults<T extends Pick<GroceryItem, "name" | "status">>(
  items: T[],
  library: LibraryOverride[],
  query: string,
  customAisles?: GroceryCustomAisle[],
  /** Rows a fuzzy name search found (core useGrocerySearch `nameHits`), so a
   *  typo still finds the row; they rank after every name that contains the query. */
  fuzzyHits: T[] = [],
  cap = 6
): GrocerySearchResults<T> {
  const add = grocerySearchAddOptions(items, library, query, customAisles, cap);
  const qKey = canonicalizeItemName(parseGroceryEntry(query).name);
  if (!qKey) return { ...add, items: [] };
  const byName = new Map<string, T>();
  // Fuzzy-only rows keep the fuzzy search's order (best match first).
  const fuzzy = new Map(fuzzyHits.map((item, i) => [item, i]));
  for (const item of items) {
    if (typeof item?.name !== "string") continue;
    const key = canonicalizeItemName(item.name);
    if (!key || !(key.includes(qKey) || fuzzy.has(item))) continue;
    const seen = byName.get(key);
    if (!seen || (seen.status !== "needed" && item.status === "needed")) byName.set(key, item);
  }
  const rank = (name: string) => {
    const key = canonicalizeItemName(name);
    return key === qKey ? 0 : key.startsWith(qKey) ? 1 : key.includes(qKey) ? 2 : 3;
  };
  const order = (item: T) => (rank(item.name) === 3 ? (fuzzy.get(item) ?? 0) : 0);
  const matched = [...byName.values()]
    .sort((a, b) => rank(a.name) - rank(b.name) || order(a) - order(b) || compareStrings(a.name, b.name))
    .slice(0, cap);
  return { ...add, items: matched };
}

/** The results card's look (the pick page mock's own values): the row
 *  buttons' drop and how far the aisle list under the card dims. */
export const GROCERY_SEARCH_CARD = {
  buttonDrop: "s",
  listDim: 0.32,
} as const;

/** The card's first label: "Already in your cupboard" while every matched
 *  row is one you have (the mock's words), "Already on your list" once one
 *  of them is needed. */
export function grocerySearchResultsHeading(items: Pick<GroceryItem, "status">[]): string {
  return items.some((i) => i.status === "needed") ? "Already on your list" : "Already in your cupboard";
}

/** True when the results card has nothing to show. */
export function grocerySearchResultsEmpty(r: GrocerySearchResults<unknown>): boolean {
  return r.items.length === 0 && !r.addName && r.librarySuggestions.length === 0;
}

/** Undo pill labels for the grocery single-tap actions, shared so web and
 *  mobile say the same thing. `name` is the item when `count` is 1. */
export const GROCERY_UNDO_LABELS = {
  added: (count: number, name: string) => (count === 1 ? `${name} added to list` : `${count} items added to list`),
  snoozed: (count: number, name: string) => (count === 1 ? `${name} snoozed` : `${count} items snoozed`),
  hidden: (count: number, name: string) => (count === 1 ? `Stopped suggesting ${name}` : `Stopped suggesting ${count} items`),
  reset: (count: number) => (count === 1 ? "1 item back to Needed" : `${count} items back to Needed`),
} as const;

/** Re-add suggestion chips shown before the rest hide behind "Show N more". */
export const RE_ADD_CHIP_CAP = 6;
/** The Home dashboard's groceries card shows fewer chips than the Groceries page. */
export const HOME_RE_ADD_CHIP_CAP = 4;

/** How far one tap moves an item's quantity, by its unit: half a kilo, 50 g, a quarter litre, 50 ml, else one. */
export function unitQtyStep(unit: string | null | undefined): number {
  const u = (unit ?? '').toLowerCase().trim();
  if (u === 'kg') return 0.5;
  if (u === 'g' || u === 'gram' || u === 'grams') return 50;
  if (u === 'l' || u === 'litre' || u === 'litres' || u === 'liter' || u === 'liters') return 0.25;
  if (u === 'ml' || u === 'millilitre' || u === 'millilitres' || u === 'milliliter') return 50;
  return 1;
}

/** The largest quantity the stepper allows, by the item's unit. */
export function unitQtyMax(unit: string | null | undefined): number {
  const u = (unit ?? '').toLowerCase().trim();
  if (u === 'kg') return 50;
  if (u === 'g' || u === 'gram' || u === 'grams') return 5000;
  if (u === 'l' || u === 'litre' || u === 'litres' || u === 'liter' || u === 'liters') return 20;
  if (u === 'ml' || u === 'millilitre' || u === 'millilitres' || u === 'milliliter') return 5000;
  return 999;
}


/** What Enter in the search bar does with the card's results. */
export type GrocerySearchEnter<T> =
  | { kind: 'need'; item: T }
  | { kind: 'already'; item: T }
  | { kind: 'library'; entry: LibraryOverride }
  | { kind: 'plain'; name: string; aisle: string }
  | null;

/**
 * Enter does what the card offers first: a row with exactly the typed name
 * comes back to the list (or is already on it), else an exact library entry
 * (keeps its learned details), else the typed name. Null when there is
 * nothing to add.
 */
export function grocerySearchEnter<T extends Pick<GroceryItem, 'name' | 'status'>>(results: GrocerySearchResults<T>, typedName: string): GrocerySearchEnter<T> {
  const key = canonicalizeItemName(typedName);
  const row = results.items[0];
  if (row && canonicalizeItemName(row.name) === key) return row.status === 'needed' ? { kind: 'already', item: row } : { kind: 'need', item: row };
  const entry = results.librarySuggestions.find((o) => canonicalizeItemName(o.item_name) === key);
  if (entry) return { kind: 'library', entry };
  if (results.addName) return { kind: 'plain', name: results.addName, aisle: results.addAisle };
  return null;
}

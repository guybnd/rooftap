// The household the landing page's screens show: Ava, Noa and Mia, one
// Saturday in their week. Dates are relative to the day the screens are
// built, so relative labels ("in 4h", "Fri") read right.
import type {
  Checklist,
  ChecklistTaskItem,
  CostItem,
  Document,
  DocumentFolder,
  DocumentLink,
  TidySuggestion,
  GroceryItem,
  Group,
  GroupEvent,
  GroupMember,
  HouseholdTask,
  LoyaltyCard,
  Recipe,
  RecipeIngredient,
  RewardPartner,
  RewardPerk,
  RewardScheme,
  AssistantConversation,
  AssistantMessage,
  AssistantStatus,
  AssistantUsage,
  ShopperOffer,
  ShopperPick,
  ShopperPriceSnapshot,
  ScoutMessage,
  ShopperSearch,
  ShopperWant,
  UserSettings,
  SetupItem,
  Apartment,
  Appointment,
  ChecklistItem,
  Occasion,
  WishlistItem,
  GiftIdea,
  MealPlanEntry,
  BinStream,
  BinPlan,
  CareJob,
  Contact,
  ContactLink,
  HealthCheck,
  HealthDay,
  HealthWorkout,
  CookSession,
  InsurancePolicy,
} from "@homeup/core";
import type { AssistantScope, AssistantSettings, HomeAssistantStatus, HomeAssistantToolInfo } from "@homeup/core";

export const GROUP = "demo-home";
export const AVA = "user-ava";
export const NOA = "user-noa";
export const MIA = "user-mia";

const now = new Date();
const pad = (n: number) => String(n).padStart(2, "0");
/** YYYY-MM-DD, `days` from today (local). */
export function day(days = 0): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** An ISO timestamp `days` from today at a local wall-clock time. */
export function at(days: number, hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, h, m).toISOString();
}
/** Days until the coming Saturday (this one if today is Saturday). */
export const SATURDAY = (6 - now.getDay() + 7) % 7;
const STAMP = at(-30, "09:00");

const base = { group_id: GROUP, created_at: STAMP, updated_at: STAMP, deleted: false };

export const group: Group = {
  id: GROUP,
  name: "Home",
  created_by: AVA,
  created_at: STAMP,
  region: "AU",
  home_address: "14 Wattle St, Brunswick",
  home_lat: -37.7664,
  home_lng: 144.9602,
  home_move_in_date: null,
  lease_end_date: day(63),
  lease_notice_days: 42,
  chosen_apartment_id: null,
};

export const groupMembers: GroupMember[] = [
  { group_id: GROUP, user_id: AVA, role: "owner", joined_at: STAMP },
  { group_id: GROUP, user_id: NOA, role: "member", joined_at: STAMP },
  { group_id: GROUP, user_id: MIA, role: "member", joined_at: STAMP },
] as GroupMember[];

export const memberProfiles: Record<string, { email: string; name: string | null; avatar: string | null }> = {
  [AVA]: { email: "ava@example.com", name: "Ava", avatar: null },
  [NOA]: { email: "noa@example.com", name: "Noa", avatar: null },
  [MIA]: { email: "mia@example.com", name: "Mia", avatar: null },
};

export const userSettings: UserSettings = {
  id: "settings-ava",
  user_id: AVA,
  rent_min: null,
  rent_max: null,
  appointment_duration_minutes: 30,
  default_section: null,
  last_used_section: "home",
  hidden_sections: null,
  section_order: null,
  costs_period: "monthly",
  costs_budget_monthly: 420000,
  costs_this_month_only: true,
  costs_hide_section_suggestions: true,
  grocery_aisle_order: null,
  grocery_aisle_units: null,
  grocery_sort_mode: null,
  grocery_suggest_dismiss: "not_now",
  checklists_completed_to_bottom: true,
  checklists_collapse_completed: false,
  checklists_default_sort: null,
  home_hero_modules: null,
  home_hero_countdown: null,
  reminder_lead_days: 14,
  tasks_upcoming_days: 90,
  health_weekly_goal: 4,
  calendar_todo_mode: "all_day",
  calendar_todo_default_time: "09:00",
  calendar_todo_default_duration_minutes: 30,
  calendar_show_pulled_events_in_todo: true,
  timezone: "Australia/Melbourne",
  mcp_enabled: true,
  mcp_read_only: false,
  mcp_allowed_tools: null,
  created_at: STAMP,
  updated_at: STAMP,
};

// ── Costs ────────────────────────────────────────────────────────────────────
const cost = (id: string, name: string, category: CostItem["category"], amount: number, cadence: CostItem["cadence"], extra: Partial<CostItem> = {}): CostItem => ({
  ...base,
  id,
  name,
  category,
  amount,
  cadence,
  is_estimate: false,
  start_date: day(-400),
  end_date: null,
  discount_end_date: null,
  provider: null,
  assigned_to: null,
  linked_section: null,
  notes: null,
  sort_order: 0,
  created_by: AVA,
  ...extra,
});

export const costItems: CostItem[] = [
  cost("c-rent", "Rent", "rent", 184000, "monthly", { start_date: day(-400) }),
  cost("c-power", "Power", "utilities", 11800, "monthly", { provider: "Origin" }),
  cost("c-internet", "Internet", "internet", 7900, "monthly", { provider: "Aussie Broadband" }),
  cost("c-insurance", "Home insurance", "insurance", 4200, "monthly", { provider: "NRMA", end_date: day(14) }),
  cost("c-gym", "Gym membership", "subscription", 5900, "monthly", { provider: "Fitness First", end_date: day(21) }),
  cost("c-netflix", "Netflix", "subscription", 2299, "monthly"),
  cost("c-jazz", "Jazz at the Lighthouse", "outing", 5600, "one_off", { start_date: day(SATURDAY), linked_section: "calendar" }),
  cost("c-grocery-est", "Groceries", "grocery_estimate", 64000, "monthly", { is_estimate: true }),
  // Shopping trips land here at the real spend, one line each.
  ...[-3, -10, -17, -24, -31, -38].map((d, i) =>
    cost(`c-trip-${i}`, "Groceries", "grocery_estimate", [6420, 11850, 7210, 9930, 8480, 10200][i], "one_off", {
      start_date: day(d),
      provider: ["FreshCo", "Woolworths", "FreshCo", "Aldi", "FreshCo", "Woolworths"][i],
      linked_section: "groceries",
      notes: "Grocery trip",
    })
  ),
];

// ── Tasks ────────────────────────────────────────────────────────────────────
export const task = (id: string, title: string, extra: Partial<HouseholdTask> = {}): HouseholdTask => ({
  ...base,
  id,
  title,
  due_date: day(0),
  due_time: null,
  offset_days: null,
  recurrence_days: null,
  done: false,
  completed_at: null,
  assigned_to: null,
  private: false,
  template_key: null,
  notes: null,
  sort_order: 0,
  priority: "medium",
  linked_checklist_id: null,
  ...extra,
});

export const tasks: HouseholdTask[] = [
  task("t-bins", "Bins out", { due_time: "19:00", assigned_to: AVA, recurrence_days: 7 }),
  task("t-plants", "Water the plants", { due_date: day(1), assigned_to: NOA, recurrence_days: 3 }),
  task("t-insurance", "Home insurance contract ends", { due_date: day(0), template_key: "cost-reminder:c-insurance:contract", notes: "Compare quotes before it renews." }),
  task("t-lease", "Renew the lease or give notice", { due_date: day(21), template_key: `lease-reminder:${GROUP}:notice`, notes: `The lease ends on ${day(63)}; 42 days' notice.` }),
  task("t-checkup", "Book: Yearly checkup", { due_date: day(-12), assigned_to: AVA, private: true, template_key: "health-reminder:hc-checkup:book:2026-12-01" }),
  task("t-warranty", "Renew Dishwasher warranty", { due_date: day(4), template_key: "doc-reminder:d-warranty:expiry", notes: "Check the dishwasher before the warranty ends." }),
  task("t-gym", "Gym membership contract ends", { due_date: day(7), template_key: "cost-reminder:c-gym:contract" }),
  task("t-hosting", "Hosting Saturday", { due_date: day(SATURDAY), assigned_to: NOA, assignees: [NOA, AVA], linked_checklist_id: "cl-hosting" }),
  task("t-plumber", "Book the plumber", { due_date: day(3), assigned_to: AVA, priority: "high", notes: "Kitchen tap drips." }),
  task("t-sheets", "Change the bed sheets", { due_date: day(SATURDAY + 1), assigned_to: NOA, recurrence_days: 14 }),
  task("t-library", "Return the library books", { due_date: day(SATURDAY + 2), assigned_to: MIA }),
  task("t-gate", "Fix the side gate latch", { due_date: day(SATURDAY + 6), assigned_to: AVA, assignees: [AVA, MIA], priority: "low", notes: "It swings open in the wind." }),
  // Just me: only Ava sees these.
  task("t-dentist-call", "Call the dentist", { due_date: day(0), due_time: "12:30", assigned_to: AVA, private: true }),
  task("t-noa-gift", "Order Noa's headphones", { due_date: day(2), assigned_to: AVA, private: true, notes: "Before the sale ends." }),
  task("t-vacuum", "Vacuum the lounge", { due_date: day(-1), assigned_to: MIA, done: true, completed_at: at(-1, "17:20"), recurrence_days: 7 }),
  task("t-water", "Pay the water bill", { due_date: day(-2), assigned_to: AVA, done: true, completed_at: at(-2, "08:45") }),
  task("t-sensor", "Replace hallway sensor battery", { due_date: day(SATURDAY), assigned_to: AVA, notes: "Added by your assistant: the sensor reported 8%." }),
];

// ── Checklists ───────────────────────────────────────────────────────────────
export const checklists: Checklist[] = [
  {
    ...base,
    id: "cl-hosting",
    title: "Hosting Saturday",
    type: "shopping",
    template_key: null,
    source_checklist_id: null,
    completed_at: null,
    scheduled_date: day(SATURDAY),
    linked_task_id: "t-hosting",
    log_costs: true,
    repeat_cadence_days: null,
    repeat_renewal_mode: null,
    created_by: NOA,
  },
  {
    ...base,
    id: "cl-reset",
    title: "Weekly reset",
    type: "repeating",
    template_key: null,
    source_checklist_id: null,
    completed_at: null,
    scheduled_date: null,
    linked_task_id: null,
    log_costs: false,
    repeat_cadence_days: 7,
    repeat_renewal_mode: "reset",
    created_by: AVA,
  },
  {
    ...base,
    id: "cl-beach",
    title: "Beach bag",
    type: "plain",
    template_key: null,
    source_checklist_id: null,
    completed_at: null,
    scheduled_date: null,
    linked_task_id: null,
    log_costs: false,
    repeat_cadence_days: null,
    repeat_renewal_mode: null,
    created_by: MIA,
  },
];

const clItem = (id: string, checklist_id: string, label: string, order: number, extra: Partial<ChecklistTaskItem> = {}): ChecklistTaskItem => ({
  ...base,
  id,
  checklist_id,
  label,
  is_done: false,
  checked_by: null,
  checked_at: null,
  cost_cents: null,
  linked_cost_item_id: null,
  order,
  ...extra,
});

export const checklistItems: ChecklistTaskItem[] = [
  ...["Wine", "Ice", "Lemons", "Olives", "Flowers", "Charcoal", "Napkins", "Bread", "Cheese"].map((label, i) =>
    clItem(`cli-h-${i}`, "cl-hosting", label, i, {
      cost_cents: [2800, 500, 400, 650, 1800, 1200, 300, 700, 1400][i],
      is_done: i < 3,
      checked_by: i < 3 ? NOA : null,
      checked_at: i < 3 ? at(0, "10:00") : null,
    })
  ),
  ...["Strip the beds", "Vacuum", "Bathroom", "Fridge clear-out", "Bins", "Plants"].map((label, i) => clItem(`cli-r-${i}`, "cl-reset", label, i, { is_done: i < 4, checked_by: i < 4 ? AVA : null })),
  ...["Towels", "Sunscreen", "Snacks", "Water", "Hats", "Bucket", "Book"].map((label, i) => clItem(`cli-b-${i}`, "cl-beach", label, i)),
];

// ── Groceries ────────────────────────────────────────────────────────────────
export const grocery = (id: string, name: string, aisle: string, extra: Partial<GroceryItem> = {}): GroceryItem => ({
  ...base,
  id,
  name,
  aisle,
  quantity: 1,
  unit: null,
  status: "needed",
  notes: null,
  assigned_to: null,
  private: false,
  template_key: null,
  sort_order: 0,
  created_by: AVA,
  updated_by: AVA,
  recurrence_days: null,
  status_changed_at: at(-1, "18:00"),
  last_purchased_at: null,
  last_price: null,
  lowest_price: null,
  expiry_date: null,
  shelf_life_days: null,
  price_cents: null,
  is_essential: false,
  recipe_note: null,
  recipe_source_id: null,
  re_add_snoozed_until: null,
  re_add_dismissed_at: null,
  ...extra,
});

export const groceries: GroceryItem[] = [
  grocery("g-milk", "Milk", "dairy_eggs", { quantity: 2, unit: "L", price_cents: 360, is_essential: true, shelf_life_days: 7 }),
  grocery("g-ricotta", "Ricotta", "dairy_eggs", { quantity: 250, unit: "g", price_cents: 480, recipe_note: "250 g for Lasagne", recipe_source_id: "r-lasagne" }),
  grocery("g-sheets", "Lasagne sheets", "pantry", { price_cents: 320, recipe_note: "12 for Lasagne", recipe_source_id: "r-lasagne" }),
  grocery("g-lemons", "Lemons", "produce", { quantity: 4, price_cents: 300 }),
  grocery("g-spinach", "Spinach", "produce", { price_cents: 350 }),
  grocery("g-bread", "Sourdough", "bakery", { price_cents: 750, is_essential: true }),
  grocery("g-oatmilk", "Oat milk", "drinks", { price_cents: 420 }),
  grocery("g-binbags", "Bin bags", "household", { price_cents: 650 }),
  // Named to sort after the story's rows (essentials first, then A to Z), so those stay in view.
  grocery("g-oats", "Rolled oats", "pantry", { unit: "kg", price_cents: 450, last_price: 450, lowest_price: 380 }),
  grocery("g-salmon", "Salmon fillets", "meat_seafood", { quantity: 2, price_cents: 1600, created_by: NOA }),
  grocery("g-strawberries", "Strawberries", "produce", { price_cents: 500, assigned_to: MIA, notes: "For school lunches", created_by: MIA }),
  grocery("g-toothpaste", "Toothpaste", "household", { price_cents: 400, created_by: NOA }),
  grocery("g-washing", "Washing powder", "household", { price_cents: 1400 }),
  // In the house, and past its shelf life: Groceries suggests buying it again.
  grocery("g-yoghurt", "Greek yoghurt", "dairy_eggs", { status: "have", shelf_life_days: 7, last_purchased_at: at(-10, "11:00"), status_changed_at: at(-10, "11:00"), price_cents: 590, last_price: 590 }),
  grocery("g-berries", "Blueberries", "produce", { status: "have", shelf_life_days: 5, last_purchased_at: at(-8, "11:00"), status_changed_at: at(-8, "11:00"), price_cents: 650, last_price: 650 }),
  // In the house, fine.
  grocery("g-mince", "Beef mince", "meat_seafood", { status: "have", quantity: 500, unit: "g", shelf_life_days: 3, last_purchased_at: at(-1, "11:00"), status_changed_at: at(-1, "11:00"), price_cents: 900 }),
  grocery("g-passata", "Passata", "pantry", { status: "have", last_purchased_at: at(-3, "11:00"), status_changed_at: at(-3, "11:00"), price_cents: 280 }),
  grocery("g-onion", "Onions", "produce", { status: "have", last_purchased_at: at(-3, "11:00"), status_changed_at: at(-3, "11:00"), price_cents: 200 }),
  grocery("g-parmesan", "Parmesan", "dairy_eggs", { status: "have", last_purchased_at: at(-6, "11:00"), status_changed_at: at(-6, "11:00"), price_cents: 820 }),
  grocery("g-eggs", "Eggs", "dairy_eggs", { status: "have", last_purchased_at: at(-2, "11:00"), status_changed_at: at(-2, "11:00"), price_cents: 700 }),
  grocery("g-potatoes", "Potatoes", "produce", { status: "have", quantity: 2, unit: "kg", last_purchased_at: at(-3, "11:00"), status_changed_at: at(-3, "11:00"), price_cents: 500 }),
  grocery("g-steak", "Scotch fillet", "meat_seafood", { status: "have", quantity: 2, last_purchased_at: at(-1, "11:00"), status_changed_at: at(-1, "11:00"), price_cents: 2400 }),
  grocery("g-rice", "Jasmine rice", "pantry", { status: "have", unit: "kg", last_purchased_at: at(-12, "11:00"), status_changed_at: at(-12, "11:00"), price_cents: 450 }),
  grocery("g-butter", "Butter", "dairy_eggs", { status: "have", last_purchased_at: at(-4, "11:00"), status_changed_at: at(-4, "11:00"), price_cents: 650 }),
  grocery("g-cereal", "Weet-Bix", "pantry", { status: "have", last_purchased_at: at(-9, "11:00"), status_changed_at: at(-9, "11:00"), price_cents: 520 }),
];

/** The same list mid-shop: most of it in the trolley today. */
export function groceriesMidShop(): GroceryItem[] {
  const got = new Set(["g-milk", "g-ricotta", "g-sheets", "g-lemons", "g-spinach", "g-bread"]);
  // Early afternoon: the same date in UTC, which the day comparison uses.
  return groceries.map((g) => (got.has(g.id) ? { ...g, status: "bought", last_purchased_at: at(0, "14:00"), status_changed_at: at(0, "14:00"), last_price: g.price_cents } : g));
}

/** Today's shopping trip, tracked, before Done shopping. */
export function todaysSession() {
  return {
    id: "gs-today",
    group_id: GROUP,
    session_date: day(0),
    summed_total_cents: 2560,
    override_total_cents: null,
    receipt_total_cents: null,
    retailer: null,
    receipt_path: null,
    receipt_name: null,
    tracking: "on",
    cost_item_id: "c-trip-today",
    closed_at: null,
    created_by: AVA,
    created_at: at(0, "14:00"),
    updated_at: at(0, "14:00"),
  };
}

export const loyaltyCards: LoyaltyCard[] = [
  { ...base, id: "lc-flybuys", created_by: AVA, name: "Flybuys", number: "6014355001234568", format: "code128", scheme_id: "rs-flybuys", private: false, expires_on: null, notes: null },
  { ...base, id: "lc-rewards", created_by: NOA, name: "Everyday Rewards", number: "9355000012345", format: "ean13", scheme_id: "rs-everyday", private: false, expires_on: null, notes: null },
  { ...base, id: "lc-ikea", created_by: MIA, name: "IKEA Family", number: "6275980123456789", format: "code128", scheme_id: "rs-ikea", private: false, expires_on: null, notes: null },
  { ...base, id: "lc-costco", created_by: AVA, name: "Costco", number: "111234567890", format: "code128", scheme_id: "rs-costco", private: true, expires_on: day(24), notes: "Renew at the membership desk" },
];

// ── Rewards ──────────────────────────────────────────────────────────────────
// Each scheme with its partner stores (core's AU starter list) and perks. The
// brand keys are core's brandKey(name), written out: core's runtime is not
// loaded yet when the stores read these fixtures.
const scheme = (id: string, name: string, kind: RewardScheme["kind"], color: string, catalog: string | null): RewardScheme => ({
  ...base,
  id,
  name,
  kind,
  website: null,
  partners_url: null,
  color,
  catalog_id: catalog,
  notes: null,
  created_by: AVA,
});

export const rewardSchemes: RewardScheme[] = [
  scheme("rs-flybuys", "Flybuys", "loyalty", "#1F4FA8", "au-flybuys"),
  scheme("rs-everyday", "Everyday Rewards", "loyalty", "#E0602A", "au-everyday-rewards"),
  scheme("rs-ikea", "IKEA Family", "loyalty", "#18284A", "au-ikea-family"),
  scheme("rs-costco", "Costco", "membership", "#C8202F", "au-costco"),
];

const partner = (schemeId: string, name: string, category: string): RewardPartner => ({
  ...base,
  id: `rp-${schemeId.slice(3)}-${name.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
  scheme_id: schemeId,
  name,
  brand_key: name.toLowerCase().replace(/&/g, "and").replace(/^the\s+/, "").replace(/[^a-z0-9]/g, ""),
  category,
  online_only: false,
  created_by: AVA,
});

export const rewardPartners: RewardPartner[] = [
  ...[["Coles", "Groceries"], ["Kmart", "Shopping"], ["Target", "Shopping"], ["Officeworks", "Shopping"], ["Liquorland", "Liquor"], ["First Choice Liquor Market", "Liquor"]].map(([n, c]) => partner("rs-flybuys", n, c)),
  ...[["Woolworths", "Groceries"], ["BIG W", "Shopping"], ["BWS", "Liquor"], ["Ampol", "Fuel"]].map(([n, c]) => partner("rs-everyday", n, c)),
  partner("rs-ikea", "IKEA", "Home"),
  partner("rs-costco", "Costco", "Groceries"),
];

const perk = (id: string, schemeId: string, title: string, kind: RewardPerk["kind"], value: number | null, extra: Partial<RewardPerk> = {}): RewardPerk => ({
  ...base,
  id,
  scheme_id: schemeId,
  partner_id: null,
  title,
  kind,
  value,
  conditions: null,
  valid_until: null,
  created_by: AVA,
  ...extra,
});

export const rewardPerks: RewardPerk[] = [
  perk("pk-ow-print", "rs-flybuys", "10% off print and copy", "percent", 10, { partner_id: "rp-flybuys-officeworks", valid_until: day(5) }),
  perk("pk-fb-points", "rs-flybuys", "1 point per $1 spent", "other", null),
  perk("pk-kmart", "rs-flybuys", "4x points on homewares", "points", 4, { partner_id: "rp-flybuys-kmart", valid_until: day(12), conditions: "Activate the offer in the app first" }),
  perk("pk-bws", "rs-everyday", "$10 off a $50 spend", "amount", 10, { partner_id: "rp-everyday-bws", valid_until: day(9) }),
  perk("pk-ampol", "rs-everyday", "4c off a litre", "other", null, { partner_id: "rp-everyday-ampol" }),
  perk("pk-ew-points", "rs-everyday", "1 point per $1 spent", "other", null),
  perk("pk-ikea-coffee", "rs-ikea", "Free tea or coffee", "freebie", null, { conditions: "In the IKEA restaurant" }),
  perk("pk-ikea-sofa", "rs-ikea", "15% off sofas", "percent", 15, { valid_until: day(20) }),
  perk("pk-costco", "rs-costco", "Member prices on fuel", "other", null),
];

// ── Recipes ──────────────────────────────────────────────────────────────────
export const recipes: Recipe[] = [
  {
    ...base,
    id: "r-lasagne",
    title: "Lasagne",
    cuisines: ["Italian"],
    method: "baking",
    instructions: [
      "Brown the mince with the onion, then add the passata and simmer for 20 minutes.",
      "Mix the ricotta with half the parmesan and a pinch of nutmeg.",
      "Layer sauce, sheets and ricotta in a dish, three times over.",
      "Top with the rest of the parmesan and bake at 180° for 40 minutes.",
      "Rest for 10 minutes before cutting.",
    ].join("\n"),
    servings: 6,
    prep_minutes: 20,
    cook_minutes: 60,
    source: "Nonna's book, p. 42",
    source_type: "photo",
    draft: false,
    created_by: AVA,
  },
  {
    ...base,
    id: "r-curry",
    title: "Green curry",
    cuisines: ["Thai"],
    method: "cooking",
    instructions: [
      "Slice the chicken into strips and cut the beans in half.",
      "Fry the curry paste in a splash of coconut milk for 2 minutes, until it smells good.",
      "Add the chicken and cook for 5 minutes, turning it once.",
      "Pour in the rest of the coconut milk and the stock, then simmer for 15 minutes.",
      "Add the beans and cook for 3 minutes. Season with fish sauce and lime, then stir in the basil.",
      "Serve with rice.",
    ].join("\n"),
    servings: 4,
    prep_minutes: 15,
    cook_minutes: 25,
    source: null,
    source_type: "manual",
    draft: false,
    created_by: NOA,
  },
  {
    ...base,
    id: "r-banana",
    title: "Banana bread",
    cuisines: [],
    method: "baking",
    instructions: [
      "Heat the oven to 175° and line a loaf tin.",
      "Mash the bananas, then whisk in the eggs, melted butter and sugar.",
      "Fold in the flour and a pinch of salt until just mixed.",
      "Pour into the tin and bake for 55 minutes, until a skewer comes out clean.",
      "Cool in the tin for 10 minutes, then turn out onto a rack.",
    ].join("\n"),
    servings: 8,
    prep_minutes: 15,
    cook_minutes: 55,
    source: "photo",
    source_type: "photo",
    draft: false,
    created_by: MIA,
  },
  {
    ...base,
    id: "r-steak",
    title: "Steak and potatoes",
    cuisines: [],
    method: "cooking",
    instructions: [
      "Season the steaks with salt and pepper and leave them out of the fridge.",
      "Cut the potatoes into chunks and boil for 8 minutes, then drain.",
      "Toss the potatoes with oil and rosemary and roast at 220° for 20 minutes.",
      "Sear the steaks in a hot pan for 3 minutes on each side.",
      "Rest the steaks for 5 minutes, then slice and serve with the potatoes.",
    ].join("\n"),
    servings: 2,
    prep_minutes: 10,
    cook_minutes: 30,
    nutrition: { kcal: 640, protein_g: 46, carbs_g: 52, fat_g: 28, from: "estimate" },
    source: null,
    source_type: "manual",
    draft: false,
    created_by: AVA,
  },
];

const ing = (recipe_id: string, i: number, name: string, item_name: string, quantity: number | null, unit: string | null): RecipeIngredient => ({
  ...base,
  id: `ri-${recipe_id}-${i}`,
  recipe_id,
  name,
  item_name,
  quantity,
  unit,
  position: i,
});

export const recipeIngredients: RecipeIngredient[] = [
  ing("r-lasagne", 0, "500 g beef mince", "Beef mince", 500, "g"),
  ing("r-lasagne", 1, "1 onion, diced", "Onions", 1, null),
  ing("r-lasagne", 2, "700 g passata", "Passata", 700, "g"),
  ing("r-lasagne", 3, "250 g ricotta", "Ricotta", 250, "g"),
  ing("r-lasagne", 4, "12 lasagne sheets", "Lasagne sheets", 12, null),
  ing("r-lasagne", 5, "100 g parmesan, grated", "Parmesan", 100, "g"),
  ing("r-lasagne", 6, "2 eggs", "Eggs", 2, null),
  ing("r-steak", 0, "2 scotch fillet steaks", "Scotch fillet", 2, null),
  ing("r-steak", 1, "600 g potatoes", "Potatoes", 600, "g"),
  ing("r-steak", 2, "2 sprigs rosemary", "Rosemary", 2, null),
  ing("r-curry", 0, "400 g chicken thigh", "Chicken thigh", 400, "g"),
  ing("r-curry", 1, "1 tin coconut milk", "Coconut milk", 1, null),
  ing("r-curry", 2, "3 tbsp green curry paste", "Green curry paste", 3, "tbsp"),
  ing("r-curry", 3, "200 g green beans", "Green beans", 200, "g"),
  ing("r-curry", 4, "250 ml chicken stock", "Chicken stock", 250, "ml"),
  ing("r-curry", 5, "1 handful Thai basil", "Thai basil", null, null),
  ing("r-banana", 0, "3 ripe bananas", "Bananas", 3, null),
  ing("r-banana", 1, "2 eggs", "Eggs", 2, null),
  ing("r-banana", 2, "250 g self-raising flour", "Flour", 250, "g"),
  ing("r-banana", 3, "100 g butter, melted", "Butter", 100, "g"),
  ing("r-banana", 4, "100 g brown sugar", "Brown sugar", 100, "g"),
];

// ── Calendar ─────────────────────────────────────────────────────────────────
export const event = (id: string, title: string, starts: string, ends: string, extra: Partial<GroupEvent> = {}): GroupEvent => ({
  ...base,
  id,
  created_by: AVA,
  title,
  category: "general",
  starts_at: starts,
  ends_at: ends,
  is_all_day: false,
  location: null,
  notes: null,
  private: false,
  reminder_days: [],
  cost_item_id: null,
  travel_mode: null,
  travel_minutes: null,
  leave_notified_for: null,
  ...extra,
});

export const events: GroupEvent[] = [
  event("e-swim", "Mia's swimming lesson", at(SATURDAY + 2, "16:30"), at(SATURDAY + 2, "17:15"), { created_by: NOA, location: "Aquatic Centre" }),
  event("e-dinner", "Dinner at Sam and Priya's", at(SATURDAY + 1, "18:30"), at(SATURDAY + 1, "21:30"), { category: "social", created_by: NOA }),
  {
    ...base,
    id: "e-jazz",
    created_by: NOA,
    title: "Jazz at the Lighthouse",
    category: "social",
    starts_at: at(SATURDAY, "19:00"),
    ends_at: at(SATURDAY, "22:00"),
    is_all_day: false,
    location: "Lighthouse Bar, 12 Harbour Rd",
    notes: "Tickets from the link Noa shared.",
    private: false,
    reminder_days: [1],
    cost_item_id: "c-jazz",
    travel_mode: "drive",
    travel_minutes: 28,
    leave_notified_for: null,
  },
  {
    ...base,
    id: "e-plumber",
    created_by: AVA,
    title: "Plumber visit",
    category: "household",
    starts_at: at(3, "09:00"),
    ends_at: at(3, "10:00"),
    is_all_day: false,
    location: null,
    notes: "Kitchen tap",
    private: false,
    reminder_days: [1],
    cost_item_id: null,
    travel_mode: null,
    travel_minutes: null,
    leave_notified_for: null,
  },
];

/** Google Calendar rows the app pulls in, as GET /api/calendar/events returns them. */
export const googleEvents = [
  {
    id: "gc-mia",
    user_id: AVA,
    gcal_event_id: "gcal-1",
    gcal_calendar_id: "primary",
    title: "Mia's birthday",
    description: null,
    location: null,
    starts_at: at(SATURDAY + 1, "00:00"),
    ends_at: at(SATURDAY + 2, "00:00"),
    is_all_day: true,
    html_link: null,
    visibility: "group",
    matched_apartment_id: null,
    state: "synced",
    imported_appointment_id: null,
    imported_task_id: null,
    created_at: STAMP,
    updated_at: STAMP,
  },
  {
    id: "gc-dentist",
    user_id: AVA,
    gcal_event_id: "gcal-2",
    gcal_calendar_id: "primary",
    title: "Dentist",
    description: null,
    location: "Smile Dental, Carlton",
    starts_at: at(2, "14:30"),
    ends_at: at(2, "15:15"),
    is_all_day: false,
    html_link: null,
    visibility: "private",
    matched_apartment_id: null,
    state: "synced",
    imported_appointment_id: null,
    imported_task_id: null,
    created_at: STAMP,
    updated_at: STAMP,
  },
];

/** A Google Calendar event that looks like a viewing, as GET /api/calendar/suggestions returns it. */
export const googleSuggestions = [
  {
    ...googleEvents[1],
    id: "gc-inspection",
    gcal_event_id: "gcal-3",
    title: "Inspection 12 Separation St",
    location: "12 Separation St, Northcote",
    starts_at: at(SATURDAY, "11:00"),
    ends_at: at(SATURDAY, "11:20"),
    visibility: "group",
    matched_apartment_id: "ap-wattle",
    state: "suggested",
  },
];

// ── Documents ────────────────────────────────────────────────────────────────
const doc = (id: string, title: string, doc_type: Document["doc_type"], extra: Partial<Document> = {}): Document => ({
  ...base,
  id,
  storage_path: `${GROUP}/${id}.pdf`,
  filename: `${title}.pdf`,
  mime_type: "application/pdf",
  size_bytes: 240_000,
  doc_type,
  title,
  parsed: null,
  source: "capture",
  expiry_date: null,
  tags: [],
  metadata: {},
  uploaded_by: AVA,
  folder_id: null,
  ...extra,
});

export const documents: Document[] = [
  doc("d-warranty", "Dishwasher warranty", "warranty", { expiry_date: day(21), tags: ["kitchen"], metadata: { manufacturer: "Bosch", model: "SMS4HVI33E", purchase_date: day(-709) }, source: "warranty" }),
  doc("d-gym", "Gym membership contract", "contract", { expiry_date: day(21), tags: ["fitness"], uploaded_by: NOA }),
  doc("d-lease", "Lease agreement", "lease_contract", { expiry_date: day(63), tags: ["house"], metadata: { counterparty: "Ray White Brunswick", property: "14 Wattle St", start_date: day(-302) } }),
  doc("d-insurance", "Home insurance policy", "insurance", { expiry_date: day(14), metadata: { provider: "NRMA", policy_no: "HP-4471-220" } }),
  doc("d-receipt", "FreshCo receipt", "receipt", { source: "grocery", mime_type: "image/jpeg", filename: "receipt.jpg", created_at: at(-3, "11:20"), updated_at: at(-3, "11:20") }),
  doc("d-manual", "Dishwasher manual", "appliance_manual", { tags: ["kitchen"] }),
];

/** What Tidy suggests for each file, as POST /api/documents/tidy answers it: two files share one new folder. */
export function tidyAnswer(id: string): TidySuggestion {
  const row = documents.find((d) => d.id === id);
  const to: Record<string, string> = { "d-warranty": "Kitchen", "d-manual": "Kitchen", "d-lease": "Home papers", "d-insurance": "Home papers", "d-receipt": "Receipts", "d-gym": "Memberships" };
  const tags: Record<string, string[]> = { "d-insurance": ["house"], "d-receipt": ["groceries"] };
  return { title: row?.title ?? "Document", docType: row?.doc_type ?? "other", folderId: null, newFolder: to[id] ?? null, expiryDate: null, tags: tags[id] ?? [], by: "model" };
}

export const documentLinks: DocumentLink[] = [
  { id: "dl-1", document_id: "d-gym", group_id: GROUP, entity_type: "cost_item", entity_id: "c-gym", link_role: "contract", created_at: STAMP },
  { id: "dl-2", document_id: "d-insurance", group_id: GROUP, entity_type: "cost_item", entity_id: "c-insurance", link_role: "policy", created_at: STAMP },
  { id: "dl-3", document_id: "d-receipt", group_id: GROUP, entity_type: "cost_item", entity_id: "c-trip-0", link_role: "receipt", created_at: STAMP },
];

/** The Jazz night's ticket, filed in Event tickets and linked to the event. Only the README scenes seed these. */
export const ticketsFolder: DocumentFolder = { id: "f-tickets", group_id: GROUP, name: "Event tickets", parent_id: null, created_by: NOA, created_at: STAMP, updated_at: STAMP };
export const jazzTicket = doc("d-jazz-ticket", "Jazz at the Lighthouse ticket", "other", { folder_id: "f-tickets", uploaded_by: NOA, tags: ["tickets"] });
/** Documents linked to Groceries, Recipes and Home Setup, for the landing page's module map. Only the map scenes seed these. */
export const lasagnePhoto = doc("d-lasagne-photo", "Lasagne recipe photo", "other", { source: "capture", mime_type: "image/jpeg", filename: "lasagne.jpg", tags: ["recipes"], created_at: at(-5, "18:40"), updated_at: at(-5, "18:40") });
export const fridgeReceipt = doc("d-fridge-receipt", "Fridge receipt", "receipt", { source: "capture", tags: ["kitchen"], created_at: at(-12, "15:10"), updated_at: at(-12, "15:10") });
export const mapDocumentLinks: DocumentLink[] = [
  { id: "dl-receipt-trip", document_id: "d-receipt", group_id: GROUP, entity_type: "grocery_session", entity_id: "gs-0", link_role: "receipt", created_at: STAMP },
  { id: "dl-lasagne", document_id: "d-lasagne-photo", group_id: GROUP, entity_type: "recipe", entity_id: "r-lasagne", link_role: "source", created_at: STAMP },
  { id: "dl-fridge", document_id: "d-fridge-receipt", group_id: GROUP, entity_type: "setup_item", entity_id: "su-fridge", link_role: "receipt", created_at: STAMP },
];
/** The robot vacuum's warranty, filed after the purchase. Only the README scenes seed it. */
export const vacuumWarranty = doc("d-vacuum-warranty", "Roborock Q7 warranty", "warranty", { expiry_date: day(728), tags: ["appliances"], metadata: { manufacturer: "Roborock", model: "Q7", purchase_date: day(-2) }, source: "warranty", created_at: at(-2, "18:00"), updated_at: at(-2, "18:00") });
export const jazzTicketLink: DocumentLink = { id: "dl-jazz", document_id: "d-jazz-ticket", group_id: GROUP, entity_type: "event", entity_id: "e-jazz", link_role: "ticket", created_at: STAMP };

// ── Shopper ──────────────────────────────────────────────────────────────────
const want = (id: string, title: string, extra: Partial<ShopperWant> = {}): ShopperWant => ({
  ...base,
  id,
  title,
  query: title,
  target_cents: null,
  budget_cents: null,
  status: "watching",
  need_by: null,
  notes: null,
  best_cents: null,
  best_store: null,
  last_checked_at: at(0, "13:10"),
  bought_at: null,
  hidden_from: [],
  created_by: AVA,
  ...extra,
});

export const shopperWants: ShopperWant[] = [
  want("w-vacuum", "Roborock Q7 robot vacuum", { need_by: day(SATURDAY), target_cents: 50000, best_cents: 44900, best_store: "JB Hi-Fi" }),
  want("w-airfryer", "Ninja dual air fryer", { best_cents: 25900, best_store: "Big W", created_by: NOA }),
  want("w-bike", "Kids' bike, 20 inch", { target_cents: 28000, best_cents: 32900, best_store: "Rebel", created_by: NOA }),
  want("w-desk", "Standing desk", { best_cents: 64900, best_store: "Officeworks" }),
  want("w-pizza", "Pizza oven", { status: "idea", last_checked_at: null }),
  want("w-rug", "Hallway runner", { status: "idea", last_checked_at: null, created_by: MIA }),
  want("w-tv", "Samsung 65\" QN85D Neo QLED", { best_cents: 189900, best_store: "The Good Guys", notes: "From Scout: best picture" }),
  // Watched from Noa's gift idea (occasions.shopper), so it is kept from Noa too.
  want("w-headphones", "Sony WH-1000XM5 headphones", { target_cents: 32900, best_cents: 34900, best_store: "JB Hi-Fi", need_by: day(16), hidden_from: [NOA] }),
  want("w-kettle", "Kettle", { status: "bought", best_cents: 8900, best_store: "Kmart", bought_at: at(-12, "10:00") }),
];

/** One daily low per want over 90 days: a wobble around the usual price, then today's. */
function history(wantId: string, usual: number, today: number, swing: number, recent: [days: number, cents: number][] = []): ShopperPriceSnapshot[] {
  return Array.from({ length: 90 }, (_, i) => {
    const ago = 89 - i;
    const near = recent.find(([d]) => ago <= d);
    const wobble = Math.round((Math.sin(i * 0.7) + Math.sin(i * 0.23)) * swing) * 100;
    const cents = ago === 0 ? today : near ? near[1] : usual + wobble;
    return {
      ...base,
      id: `s-${wantId}-${ago}`,
      want_id: wantId,
      source_id: "serpapi-google-shopping",
      store: "Google Shopping",
      price_cents: cents,
      currency: "AUD",
      captured_on: day(-ago),
    };
  });
}

export const shopperSnapshots: ShopperPriceSnapshot[] = [
  ...history("w-vacuum", 64900, 44900, 12, [[1, 47900]]),
  ...history("w-airfryer", 27900, 25900, 4),
  ...history("w-bike", 32900, 32900, 6),
  ...history("w-desk", 59900, 64900, 8, [[6, 64900]]),
];

const offer = (id: string, wantId: string, store: string, cents: number, extra: Partial<ShopperOffer> = {}): ShopperOffer => ({
  ...base,
  id,
  want_id: wantId,
  source_id: "serpapi-google-shopping",
  store,
  title: store,
  url: null,
  price_cents: cents,
  currency: "AUD",
  in_stock: true,
  distance_m: null,
  checked_at: at(0, "13:10"),
  ...extra,
});

export const shopperOffers: ShopperOffer[] = [
  offer("o-vac-jb", "w-vacuum", "JB Hi-Fi", 44900, { distance_m: 2400 }),
  offer("o-vac-gg", "w-vacuum", "The Good Guys", 47900, { distance_m: 5100 }),
  offer("o-vac-amz", "w-vacuum", "Amazon AU", 49900, { in_stock: null }),
  offer("o-vac-hn", "w-vacuum", "Harvey Norman", 54900, { distance_m: 3800, in_stock: false }),
  offer("o-vac-manual", "w-vacuum", "Bing Lee", 52900, { source_id: "manual", in_stock: null }),
];

/** The sources a self-hosted AU server ships with, as /api/shopper/sources lists them. */
export const shopperSources = [
  { id: "serpapi-google-shopping", name: "Google Shopping", capabilities: ["offers"], attribution: "Google Shopping via SerpApi", homepage: "https://serpapi.com", enabled: true },
  { id: "osm-stores", name: "OpenStreetMap", capabilities: ["stores"], attribution: "Store locations © OpenStreetMap contributors", homepage: "https://www.openstreetmap.org", enabled: true },
  { id: "ozbargain", name: "OzBargain", capabilities: ["deals"], attribution: "Deals from OzBargain", homepage: "https://www.ozbargain.com.au", enabled: true },
];

export const shopperDeals = [
  { title: "Roborock Q7 Max robot vacuum $449 at JB Hi-Fi", url: "https://www.ozbargain.com.au/", posted_at: at(-1, "08:40"), source: "OzBargain" },
];

/** One finished Scout run: a brief for a lounge TV, three picks, one already on the watchlist. */
export const scoutSearch: ShopperSearch = {
  id: "scout-tv",
  group_id: GROUP,
  brief: {
    text: "A TV for the lounge, about 65 inches, for films and the kids' games. The room gets afternoon sun.",
    budget_min_cents: null,
    budget_max_cents: 200000,
    need_by: null,
    where: ["nearby", "online"],
  },
  status: "done",
  error: null,
  stores_checked: 14,
  key_source: "household",
  created_by: AVA,
  created_at: at(-1, "20:10"),
  updated_at: at(-1, "20:11"),
  finished_at: at(-1, "20:11"),
  deleted: false,
};

const pick = (rank: number, label: string, title: string, why: string, cents: number, store: string, extra: Partial<ShopperPick> = {}): ShopperPick => ({
  id: `pick-tv-${rank}`,
  group_id: GROUP,
  search_id: scoutSearch.id,
  rank,
  label,
  title,
  why,
  price_cents: cents,
  currency: "AUD",
  store,
  url: "https://example.com/",
  in_stock: true,
  stretch: false,
  sources: [{ title: `${store} product page`, url: "https://example.com/" }],
  want_id: null,
  created_at: scoutSearch.created_at,
  updated_at: scoutSearch.created_at,
  deleted: false,
  ...extra,
});

export const scoutPicks: ShopperPick[] = [
  pick(1, "Best value", "Hisense 65\" U7 Mini-LED", "Bright enough for a sunny room, and 144 Hz for the games console. In stock 2.4 km away.", 149500, "JB Hi-Fi", {
    sources: [
      { title: "JB Hi-Fi product page", url: "https://example.com/" },
      { title: "RTINGS review", url: "https://example.com/" },
    ],
  }),
  pick(2, "Best picture", "Samsung 65\" QN85D Neo QLED", "An anti-glare screen for the afternoon sun, and good motion for sport.", 189900, "The Good Guys", { want_id: "w-tv" }),
  pick(3, "Top picture", "LG 65\" C4 OLED", "The best picture of the three. It is $200 over the budget and dimmer in a sunny room.", 219900, "Amazon AU", { stretch: true, in_stock: null }),
];

// ── Assistant ────────────────────────────────────────────────────────────────
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();
const minutesFromNow = (m: number) => new Date(now.getTime() + m * 60_000).toISOString();

const conv = (id: string, kind: AssistantConversation["kind"], title: string | null, activeMinutesAgo: number, extra: Partial<AssistantConversation> = {}): AssistantConversation => ({
  id,
  kind,
  title,
  pinned: false,
  last_active_at: minutesAgo(activeMinutesAgo),
  closes_at: null,
  pending: 0,
  ...extra,
});

export const assistantConversations: AssistantConversation[] = [
  conv("conv-household", "household", null, 6, { pending: 1 }),
  conv("conv-house", "chat", "The house tonight", 35),
  conv("conv-hosting", "chat", "Hosting Saturday", 120, { pinned: true }),
  conv("conv-holiday", "chat", "Holiday in March", 3 * 24 * 60),
  conv("conv-week", "chat", "Cooking this week", 4 * 24 * 60),
  conv("conv-microwave", "chat", "Find a microwave", 19),
  conv("conv-filter", "chat", "Aircon filter", 5 * 24 * 60),
  // Quick asks still open, so each one shows its answer and takes a follow-up.
  conv("conv-dinner", "quick", "Dinner tonight", 8, { closes_at: minutesFromNow(22) }),
  conv("conv-dentist", "quick", "When is the dentist?", 12, { closes_at: minutesFromNow(18) }),
];

// The summaries are core's describeProposal lines, written out: core's
// runtime is not loaded yet when the stores read these fixtures.
const proposal = (state: "pending" | "confirmed", items: [tool: string, module: AssistantScope, args: Record<string, unknown>, summary: string][]) => ({
  state,
  items: items.map(([tool, module, args, summary]) => ({ tool, module, args, summary })),
});

const msg = (id: string, role: AssistantMessage["role"], minutes: number, content: string, extra: Partial<AssistantMessage> = {}): AssistantMessage => ({
  id,
  role,
  content,
  author: null,
  channel: "app",
  created_at: minutesAgo(minutes),
  proposal: null,
  cost_micros: null,
  ...extra,
});

/** The household thread: Noa on Telegram, Ava in the app, one answer each. */
export const householdThread: AssistantMessage[] = [
  msg("m-1", "user", 52, "We are out of milk and eggs. Are the bins tonight?", { author: "Noa", channel: "telegram" }),
  msg("m-2", "assistant", 51, "Yes. **Bins out** is due at 7 PM tonight and it is assigned to you. Shall I add milk and eggs to the list?", {
    channel: "telegram",
    proposal: proposal("confirmed", [
      ["create_grocery_item", "groceries", { name: "Milk" }, 'Add "Milk" to Groceries'],
      ["create_grocery_item", "groceries", { name: "Eggs" }, 'Add "Eggs" to Groceries'],
    ]),
  }),
  msg("m-3", "user", 7, "Book the plumber for Thursday at 9 and put the call-out fee in the budget.", { author: "Ava" }),
  msg("m-4", "assistant", 6, "The call-out fee from the quote is **$120**. These two changes wait for your OK:", {
    proposal: proposal("pending", [
      ["create_event", "calendar", { title: "Plumber" }, 'Add "Plumber" to Calendar'],
      ["create_cost_item", "costs", { name: "Plumber call-out" }, 'Add "Plumber call-out" to Budget'],
    ]),
  }),
];

/** A named chat with Home Assistant connected: one look-up, then lights and heating, done under Act. */
const houseChat: AssistantMessage[] = [
  msg("h-1", "user", 42, "Is everything locked? We are out until 10.", { author: "Ava" }),
  msg("h-2", "assistant", 41, "The front door and the back door are **locked**. The garage door is **open**, and the hallway motion sensor battery is at 9%. Shall I close the garage and add AA batteries to the list?", {
    proposal: proposal("confirmed", [
      ["ha_HassTurnOff", "home-assistant", { name: "Garage door" }, 'Turn off "Garage door" in Home Assistant'],
      ["create_grocery_item", "groceries", { name: "AA batteries" }, 'Add "AA batteries" to Groceries'],
    ]),
  }),
  msg("h-3", "user", 38, "Thanks. Turn on the porch light, and warm the lounge to 21 for when we get back.", { author: "Ava" }),
  msg("h-4", "assistant", 37, "Done. The porch light is on, and the lounge thermostat is set to **21°C**. It reads 18.5°C now.", {
    proposal: proposal("confirmed", [
      ["ha_HassTurnOn", "home-assistant", { name: "Porch light" }, 'Turn on "Porch light" in Home Assistant'],
      ["ha_HassClimateSetTemperature", "home-assistant", { name: "Lounge", temperature: 21 }, 'Climate set temperature "Lounge" in Home Assistant'],
    ]),
  }),
];

/** A named chat that planned Saturday: the lasagne's missing ingredients on the list, wine on the checklist. */
const hostingChat: AssistantMessage[] = [
  msg("s-1", "user", 130, "Six people on Saturday at 7. We are making the lasagne. What do we still need?", { author: "Ava" }),
  msg("s-2", "assistant", 129, "The lasagne needs **ricotta** and **lasagne sheets**. The rest is in the house. The Hosting Saturday checklist has no wine yet. Shall I add both?", {
    proposal: proposal("confirmed", [
      ["add_recipe_to_groceries", "recipes", { recipe: "Lasagne" }, "Add a recipe's ingredients to Groceries"],
      ["add_checklist_item", "checklists", { label: "Wine" }, 'Add "Wine" to a checklist'],
    ]),
  }),
  msg("s-3", "user", 121, "Yes. And remind Noa to pick up the chairs on Friday.", { author: "Ava" }),
  msg("s-4", "assistant", 120, "Done. Ricotta and lasagne sheets are on the list, and **Pick up the chairs** is in Tasks for Noa, due Friday.", {
    proposal: proposal("confirmed", [["create_task", "household", { title: "Pick up the chairs" }, 'Add "Pick up the chairs" to Tasks']]),
  }),
];

/** A named chat that plans the week's cooking from the recipes and the list. */
const weekChat: AssistantMessage[] = [
  msg("w-1", "user", 4 * 24 * 60 + 6, "What can we cook this week? Plan one shopping trip for it.", { author: "Ava" }),
  msg("w-2", "assistant", 4 * 24 * 60 + 5, "You can make **Steak and potatoes** now with what is in the house. **Lasagne** needs ricotta and lasagne sheets. Shall I add them to the grocery list?", {
    proposal: proposal("confirmed", [["add_recipe_to_groceries", "recipes", { recipe: "Lasagne" }, "Add a recipe's ingredients to Groceries"]]),
  }),
  msg("w-3", "assistant", 4 * 24 * 60 + 4, "Done. Ricotta and lasagne sheets are on the list, marked for the lasagne."),
];

/** A named chat that searched the web for places near Ava, then added the part to the list. */
const filterChat: AssistantMessage[] = [
  msg("f-1", "user", 5 * 24 * 60 + 9, "The lounge aircon filter is torn. Where can I get a Fujitsu one near me today?", { author: "Ava" }),
  msg("f-2", "assistant", 5 * 24 * 60 + 8, "Two places near you list Fujitsu filters:\n\n1. **Bunnings Hawthorn East**, 2.1 km, open until 9 PM\n2. **Appliance Spare Parts Richmond**, 4.8 km, open until 5:30 PM\n\nThe search started from where you are now. Bring the old filter to match the size. Shall I put it on the list?"),
  msg("f-3", "user", 5 * 24 * 60 + 7, "Yes, under hardware.", { author: "Ava" }),
  msg("f-4", "assistant", 5 * 24 * 60 + 6, "Done. **Aircon filter** is on the list under Hardware.", {
    proposal: proposal("confirmed", [["create_grocery_item", "groceries", { name: "Aircon filter" }, 'Add "Aircon filter" to Groceries']]),
  }),
];

/** A quick ask, read only. */
const dinnerChat: AssistantMessage[] = [
  msg("d-1", "user", 9, "What can we cook tonight with what we have?", { author: "Ava" }),
  msg("d-2", "assistant", 8, "You can make **Steak and potatoes** now. Every ingredient is in the house. **Green curry** needs only coconut milk."),
];

/** A named chat from earlier in the week: flights in the budget, the dates on the calendar. */
const holidayChat: AssistantMessage[] = [
  msg("v-1", "user", 3 * 24 * 60 + 6, "We booked Bali for 14 to 21 March. Flights were $1,840. Put them in the budget and block the dates.", { author: "Ava" }),
  msg("v-2", "assistant", 3 * 24 * 60 + 5, "Done. **Bali flights** is a one-off cost of $1,840 in Travel, and **Bali** is on the calendar from 14 to 21 March. Nothing else is booked that week.", {
    proposal: proposal("confirmed", [
      ["create_cost_item", "costs", { name: "Bali flights" }, 'Add "Bali flights" to Budget'],
      ["create_event", "calendar", { title: "Bali" }, 'Add "Bali" to Calendar'],
    ]),
  }),
  msg("v-3", "user", 3 * 24 * 60 + 2, "Who feeds the plants while we are away?", { author: "Ava" }),
  msg("v-4", "assistant", 3 * 24 * 60 + 1, "**Water the plants** repeats every 3 days and is assigned to Noa. Noa is on the trip too. Shall I ask in the Household chat?"),
];

/** A named chat that reads the budget. */
const spendChat: AssistantMessage[] = [
  msg("b-1", "user", 2 * 24 * 60 + 3, "How much have we spent on groceries this month?", { author: "Ava" }),
  msg("b-2", "assistant", 2 * 24 * 60 + 2, "**$255** in 3 trips: FreshCo $119 and $72, Woolworths $64. The grocery estimate is $640 a month, so **$385 is left**."),
];

/** A quick ask that reads the calendar. */
const dentistChat: AssistantMessage[] = [
  msg("q-1", "user", 13, "When is the dentist?", { author: "Ava" }),
  msg("q-2", "assistant", 12, `**Dentist** is on ${new Date(now.getTime() + 2 * 86_400_000).toLocaleDateString("en-AU", { weekday: "long" })} at 2:30 PM. Travel is about 28 minutes, so leave by 2 PM.`),
];

// ── Scout thread ─────────────────────────────────────────────────────────────
// A microwave brief the Assistant started, a question, then a change that
// searched again. Its own run so the TV run's frames stay as they are.

/** The Scout run the Assistant started: two picks, both over the $120 budget. */
export const scoutMicrowave: ShopperSearch = {
  id: "scout-mw",
  group_id: GROUP,
  brief: { text: "A 25 litre microwave for reheating and defrosting", budget_min_cents: null, budget_max_cents: 12000, need_by: null, where: ["nearby", "online"] },
  status: "done",
  error: null,
  stores_checked: 15,
  key_source: "household",
  created_by: AVA,
  created_at: minutesAgo(19),
  updated_at: minutesAgo(18),
  finished_at: minutesAgo(18),
  thread_id: null,
  deleted: false,
};

/** The run Scout started when Ava changed the search. */
export const scoutMicrowaveGrill: ShopperSearch = {
  ...scoutMicrowave,
  id: "scout-mw-2",
  brief: { ...scoutMicrowave.brief, text: "A 25 litre microwave with a grill, for reheating and defrosting", budget_max_cents: 16000 },
  stores_checked: 12,
  created_at: minutesAgo(4),
  updated_at: minutesAgo(3),
  finished_at: minutesAgo(3),
  thread_id: "scout-mw",
};

const mwPick = (search: ShopperSearch, rank: number, label: string, title: string, why: string, cents: number, store: string, extra: Partial<ShopperPick> = {}): ShopperPick => ({
  ...pick(rank, label, title, why, cents, store, extra),
  id: `pick-${search.id}-${rank}`,
  search_id: search.id,
  created_at: search.created_at,
  updated_at: search.created_at,
});

export const scoutMicrowavePicks: ShopperPick[] = [
  mwPick(scoutMicrowave, 1, "best value", "LG NeoChef 25L Smart Inverter", "The closest to the budget, with even inverter defrosting. It is $25 over.", 14500, "Go Get Appliances", { stretch: true }),
  mwPick(scoutMicrowave, 2, "other brand", "Panasonic NN-ST34NB 25L 900W", "A current model from a well regarded brand. It is $39 over, so choose it only if brand matters more than price.", 15900, "DMS Appliances", { stretch: true }),
  mwPick(scoutMicrowaveGrill, 1, "best value", "Sharp 25L Grill Microwave", "25 litres with a grill, and in stock nearby. $21 under the new budget.", 13900, "Bing Lee"),
  mwPick(scoutMicrowaveGrill, 2, "best grill", "Panasonic NN-GT35NB 23L Grill", "The best grill of the three, a little smaller at 23 litres.", 14800, "JB Hi-Fi"),
  mwPick(scoutMicrowaveGrill, 3, "biggest", "LG NeoChef 39L Smart Inverter Grill", "The biggest, for whole dinner plates and casserole dishes.", 15900, "Harvey Norman", { in_stock: null }),
];

export const scoutMicrowaveMessages: ScoutMessage[] = [
  { id: "sm-1", group_id: GROUP, thread_id: "scout-mw", role: "user", text: "Why is there nothing under $120?", pick_id: null, search_id: null, created_by: AVA, created_at: minutesAgo(9), updated_at: minutesAgo(9), deleted: false },
  {
    id: "sm-2",
    group_id: GROUP,
    thread_id: "scout-mw",
    role: "scout",
    text: "The cheapest 25 litre inverter microwaves start at $139 today. Under $120 I only found 20 litre models. If 20 litres is fine I can search for those. Otherwise pick 1 is the closest at $145.",
    pick_id: null,
    search_id: null,
    created_by: AVA,
    created_at: minutesAgo(8),
    updated_at: minutesAgo(8),
    deleted: false,
  },
  { id: "sm-3", group_id: GROUP, thread_id: "scout-mw", role: "user", text: "OK, go up to $160, but it needs a grill", pick_id: null, search_id: null, created_by: AVA, created_at: minutesAgo(5), updated_at: minutesAgo(5), deleted: false },
  { id: "sm-4", group_id: GROUP, thread_id: "scout-mw", role: "scout", text: "Searching again: up to $160, with a grill.", pick_id: null, search_id: "scout-mw-2", created_by: AVA, created_at: minutesAgo(4), updated_at: minutesAgo(4), deleted: false },
];

/** A named chat where Ava asked the Assistant to find a microwave, and it started Scout. */
const microwaveChat: AssistantMessage[] = [
  msg("k-1", "user", 20, "Can you find us a microwave? About 25 litres, under $120.", { author: "Ava" }),
  msg("k-2", "assistant", 19, "I asked Scout to look. It checks your stores and comes back in about a minute with up to three picks. [Open Scout](/shopper/scout/scout-mw)", {
    proposal: proposal("confirmed", [["start_scout", "shopper", { text: "A 25 litre microwave" }, 'Ask Scout to find "A 25 litre microwave"']]),
  }),
];

/** Each conversation's messages, by conversation id. */
export const assistantMessages: Record<string, AssistantMessage[]> = {
  "conv-household": householdThread,
  "conv-house": houseChat,
  "conv-hosting": hostingChat,
  "conv-holiday": holidayChat,
  "conv-spend": spendChat,
  "conv-dinner": dinnerChat,
  "conv-dentist": dentistChat,
  "conv-week": weekChat,
  "conv-microwave": microwaveChat,
  "conv-filter": filterChat,
};

/** Home Assistant, connected through its MCP Server integration, under Act. */
export const homeAssistantStatus: HomeAssistantStatus = {
  connection: { url: "https://ha.wattle.home", last4: "x7Qa", trust: "act", allowedTools: null, updatedAt: at(-6, "21:00") },
  isOwner: true,
  canStore: true,
};

export const homeAssistantTools: HomeAssistantToolInfo[] = [
  { name: "GetLiveContext", description: "The state of every exposed entity", kind: "read" },
  { name: "HassTurnOn", description: "Turns on a device or entity", kind: "write" },
  { name: "HassTurnOff", description: "Turns off a device or entity", kind: "write" },
  { name: "HassLightSet", description: "Sets the brightness or colour of a light", kind: "write" },
  { name: "HassClimateSetTemperature", description: "Sets the target temperature", kind: "write" },
];

export const assistantStatus: AssistantStatus = { access: "unlimited", ready: true, pending: 1, spentCents: 184, isOwner: true };

/** Self-hosted: Gemini Flash for chats, a local Llama for quick asks, no budget. */
export const assistantSettings: AssistantSettings = {
  trust: { groceries: "act", household: "ask", calendar: "ask", costs: "read" },
  helpers: {},
  chatModel: "gemini-3.1-flash-lite",
  quickModel: "ollama/llama3.1:8b",
  contextMessages: 12,
  quickAskIdleMinutes: 30,
  monthlyBudgetCents: 500,
  atLimit: "cheap",
  warnAtPercent: 80,
  showCostPerReply: true,
};

const slice = (key: string, label: string, costMicros: number, turns: number) => ({ key, label, costMicros, turns, tokens: turns * 2400 });

export const assistantUsage: AssistantUsage = {
  month: `${day(0).slice(0, 7)}-01`,
  summary: {
    costMicros: 1_840_000,
    turns: 212,
    tokens: 508_800,
    byPerson: [slice(AVA, "Ava", 1_020_000, 104), slice(NOA, "Noa", 640_000, 81), slice(MIA, "Mia", 180_000, 27)],
    byFeature: [slice("chat", "Chats", 1_120_000, 96), slice("household", "Household thread", 560_000, 58), slice("quick", "Quick asks", 160_000, 58)],
    byModel: [slice("gemini-3.1-flash-lite", "gemini-3.1-flash-lite", 1_840_000, 154), slice("ollama/llama3.1:8b", "ollama/llama3.1:8b", 0, 58)],
  },
  budgetCents: 500,
  warnAtPercent: 80,
  allowanceCents: null,
  serverMicros: 0,
  members: [
    { userId: AVA, name: "Ava", budgetCents: null, readOnly: false, spentMicros: 1_020_000 },
    { userId: NOA, name: "Noa", budgetCents: 200, readOnly: false, spentMicros: 640_000 },
    { userId: MIA, name: "Mia", budgetCents: 50, readOnly: true, spentMicros: 180_000 },
  ],
  isOwner: true,
};

export const assistantTelegram = { configured: true, botUsername: "wattle_st_bot", linked: { username: "ava_k", since: at(-9, "20:00") } };

// ── Home Setup and Home Search ───────────────────────────────────────────────
const setupItem = (id: string, room: string, name: string, extra: Partial<SetupItem> = {}): SetupItem => ({
  id,
  group_id: GROUP,
  name,
  room,
  priority: "medium",
  status: "needed",
  est_price: null,
  actual_price: null,
  where_to_buy: null,
  store_id: null,
  url: null,
  notes: null,
  assigned_to: null,
  private: false,
  template_key: null,
  ai_suggestion: null,
  sort_order: 0,
  created_by: AVA,
  created_at: STAMP,
  updated_at: STAMP,
  deleted: false,
  ...extra,
});

/** The new place, half set up: the big things in, the small things still to get. */
export const setupItems: SetupItem[] = [
  setupItem("su-fridge", "Kitchen", "Fridge/Freezer", { priority: "high", status: "installed", est_price: 1200, actual_price: 1090 }),
  setupItem("su-kettle", "Kitchen", "Kettle and toaster", { est_price: 120, where_to_buy: "Kmart", assigned_to: NOA }),
  setupItem("su-knives", "Kitchen", "Good knife set", { priority: "low", est_price: 180 }),
  setupItem("su-sofa", "Living Room", "Sofa", { priority: "high", status: "installed", est_price: 1500, actual_price: 1340 }),
  setupItem("su-rug", "Living Room", "Rug", { est_price: 260, where_to_buy: "IKEA" }),
  setupItem("su-lamp", "Living Room", "Floor lamp", { priority: "low", est_price: 90, where_to_buy: "IKEA" }),
  setupItem("su-mattress", "Bedroom", "Mattress", { priority: "high", status: "installed", est_price: 600, actual_price: 640 }),
  setupItem("su-blinds", "Bedroom", "Blackout blinds", { priority: "high", est_price: 220, assigned_to: AVA }),
  setupItem("su-towels", "Bathroom", "Towels and bath mat", { est_price: 110 }),
  setupItem("su-shelf", "Bathroom", "Over-toilet shelf", { priority: "low", est_price: 70 }),
].map((item, i) => ({ ...item, sort_order: i }));

const apartment = (id: string, address: string, suburb: string, rent: number, extra: Partial<Apartment> = {}): Apartment => ({
  id,
  user_id: AVA,
  group_id: GROUP,
  address,
  suburb,
  rent_per_week: rent,
  bedrooms: 2,
  bathrooms: 1,
  parking: false,
  listing_url: null,
  notes: null,
  lat: null,
  lng: null,
  agent_id: null,
  preliminary_score: null,
  nearest_supermarket_m: null,
  nearest_transport_m: null,
  disposition: null,
  move_in_date: null,
  main_location: null,
  archived: false,
  created_at: STAMP,
  updated_at: STAMP,
  deleted: false,
  ...extra,
});

/** A few places on the go for the next move. */
export const apartments: Apartment[] = [
  apartment("ap-ocean", "4/18 Rose St", "Fitzroy", 820, { bedrooms: 2, bathrooms: 2, parking: true, lat: -37.7985, lng: 144.978, preliminary_score: 8, nearest_supermarket_m: 350, nearest_transport_m: 200, notes: "Sunny, balcony faces north." }),
  apartment("ap-wattle", "12 Separation St", "Northcote", 690, { bedrooms: 3, lat: -37.7699, lng: 144.999, preliminary_score: 7, nearest_supermarket_m: 600, nearest_transport_m: 450, disposition: "to_book" }),
  apartment("ap-crown", "7/220 Sydney Rd", "Coburg", 760, { lat: -37.744, lng: 144.9645, preliminary_score: 6, nearest_supermarket_m: 150, nearest_transport_m: 500, notes: "Street noise at night." }),
];

export const appointment = (id: string, apartmentId: string, scheduledAt: string, extra: Partial<Appointment> = {}): Appointment => ({
  id,
  user_id: AVA,
  group_id: GROUP,
  apartment_id: apartmentId,
  scheduled_at: scheduledAt,
  notes: null,
  status: "scheduled",
  created_at: STAMP,
  updated_at: STAMP,
  deleted: false,
  ...extra,
});

/** What the household scores each place on. */
export const searchChecklist: ChecklistItem[] = (
  [
    ["Natural light", "Living", 8, false, false],
    ["Two bedrooms or more", "Space", 10, true, false],
    ["Under 15 minutes to the train", "Location", 7, false, false],
    ["Laundry inside", "Amenities", 5, false, false],
    ["Balcony or courtyard", "Amenities", 3, false, true],
    ["Quiet at night", "Living", 6, false, false],
  ] as const
).map(([label, category, weight, is_dealbreaker, is_bonus], order) => ({
  id: `sc-${order}`,
  user_id: AVA,
  group_id: GROUP,
  label,
  category,
  weight,
  is_dealbreaker,
  is_bonus,
  order,
  created_at: STAMP,
  updated_at: STAMP,
  deleted: false,
}));

export const appointments: Appointment[] = [
  appointment("vw-ocean", "ap-ocean", at(SATURDAY + 1, "10:30"), { notes: "Open home, bring the checklist." }),
  appointment("vw-crown", "ap-crown", at(SATURDAY + 1, "11:15")),
];


// ── Insurance ────────────────────────────────────────────────────────────────
const policy = (id: string, title: string, kind: InsurancePolicy["kind"], extra: Partial<InsurancePolicy> = {}): InsurancePolicy => ({
  ...base,
  id,
  title,
  kind,
  status: "active",
  provider: null,
  policy_number: null,
  premium_cents: null,
  premium_period: "year",
  renewal_premium_cents: null,
  excess_cents: null,
  renews_on: null,
  claims_phone: null,
  document_id: null,
  in_costs: true,
  cost_item_id: null,
  remind: true,
  remind_days_before: 30,
  private: false,
  currency: null,
  country: null,
  costs_cents: null,
  covered_user_ids: [],
  covered_other: null,
  starts_on: null,
  required_by: null,
  document_url: null,
  quotes: [],
  notes: null,
  created_by: AVA,
  ...extra,
});

/** Home and contents renews in 14 days with a dearer renewal letter; the household is comparing quotes. */
export const insurancePolicies: InsurancePolicy[] = [
  policy("ip-home", "Home and contents", "home_contents", {
    status: "to_check",
    provider: "NRMA",
    policy_number: "HCP 204 118 553",
    premium_cents: 4200,
    premium_period: "month",
    renewal_premium_cents: 4650,
    excess_cents: 50000,
    renews_on: day(14),
    starts_on: day(-351),
    claims_phone: "13 11 23",
    document_id: "d-insurance",
    cost_item_id: "c-insurance",
    covered_user_ids: [AVA, NOA, MIA],
    quotes: [
      { provider: "Budget Direct", cents: 4100, on: day(-2), note: "Same excess" },
      { provider: "AAMI", cents: 4380, on: day(-1), note: null },
    ],
    notes: "Renewal letter went up 11%.",
  }),
  policy("ip-car", "Car", "car", { provider: "Youi", premium_cents: 98000, excess_cents: 80000, renews_on: day(73), starts_on: day(-292), covered_user_ids: [AVA, NOA], notes: "Comprehensive, Mazda 3." }),
  policy("ip-health", "Health", "health", { provider: "Bupa", premium_cents: 31200, premium_period: "month", excess_cents: 50000, renews_on: day(118), covered_user_ids: [AVA, NOA, MIA] }),
  policy("ip-pet", "Pet", "pet", { provider: "Petsy", premium_cents: 3900, premium_period: "month", renews_on: day(41), covered_other: "Biscuit (dog)" }),
  policy("ip-travel", "Travel, Japan trip", "travel", { provider: "Cover-More", premium_cents: 21400, in_costs: false, remind: false, renews_on: null, starts_on: day(52), covered_user_ids: [AVA, NOA], private: false }),
];

// ── Occasions, meals, bins, home care, cooking ───────────────────────────────
const who = { created_by: AVA };
/** Mia's birthday in 16 days, kept from Mia: Ava plans the gift and the party. */
export const occasions: Occasion[] = [
  { ...base, ...who, id: "oc-noa", title: "Noa's birthday", kind: "birthday", date: day(16), repeats: true, person_id: NOA, person_name: null, budget_cents: 15000, notes: null, hidden_from: [NOA], on_calendar: true },
  { ...base, ...who, id: "oc-mum", title: "Mum's birthday", kind: "birthday", date: day(9), repeats: true, person_id: null, person_name: "Mum", budget_cents: 25000, notes: null, hidden_from: [], on_calendar: true },
  { ...base, ...who, id: "oc-anniv", title: "Our anniversary", kind: "anniversary", date: day(48), repeats: true, person_id: null, person_name: null, budget_cents: null, notes: null, hidden_from: [], on_calendar: true },
];
const gift = (id: string, occasion_id: string, title: string, status: GiftIdea["status"], price: number | null, extra: Partial<GiftIdea> = {}): GiftIdea => ({
  ...base, ...who, id, occasion_id, for_user_id: null, for_name: null, title, status, price_cents: price, url: null, notes: null, wishlist_item_id: null, shopper_want_id: null, cost_item_id: null, hidden_from: [], ...extra,
});
export const giftIdeas: GiftIdea[] = [
  gift("g-headphones", "oc-noa", "Noise-cancelling headphones", "watching", 32900, { for_user_id: NOA, hidden_from: [NOA], shopper_want_id: "w-headphones" }),
  gift("g-pottery", "oc-noa", "Pottery class for two", "booked", 9000, { for_user_id: NOA, hidden_from: [NOA] }),
  gift("g-cake", "oc-noa", "Order the cake", "idea", 6500, { for_user_id: NOA, hidden_from: [NOA] }),
  gift("g-mum-plant", "oc-mum", "Fiddle leaf fig", "bought", 6000, { for_name: "Mum", cost_item_id: "c-gift-mum" }),
  gift("g-mum-lunch", "oc-mum", "Lunch at Rosa's", "booked", 12000, { for_name: "Mum" }),
  gift("g-mum-book", "oc-mum", "The new Liane Moriarty", "idea", 3500, { for_name: "Mum" }),
];

/** The fig's Budget line (occasions.costs): a one-off Purchase, named "Gift" until the day. */
export const giftCost = cost("c-gift-mum", "Gift", "purchase", 6000, "one_off", { start_date: day(-1), linked_section: "occasions" });

/** Ava's own wishlist, which the household can read. */
export const wishlistItems: WishlistItem[] = [
  { ...base, id: "wl-1", user_id: AVA, title: "Le Creuset casserole, 26 cm", url: null, price_cents: 54900, notes: "Cerise red" },
  { ...base, id: "wl-2", user_id: AVA, title: "Kindle Paperwhite", url: null, price_cents: 26900, notes: null },
];

const meal = (id: string, days: number, recipe_id: string | null, extra: Partial<MealPlanEntry> = {}): MealPlanEntry => ({
  ...base, ...who, id, date: day(days), slot: "dinner", recipe_id, label: null, cook_user_id: null, note: null, position: 0, role: "main", ...extra,
});
/** This week's dinners, Monday to Sunday. */
export const mealPlan: MealPlanEntry[] = [
  meal("mp-0", 0, "r-steak", { cook_user_id: AVA }),
  meal("mp-1", 1, "r-curry", { cook_user_id: NOA }),
  meal("mp-2", 2, null, { label: "Leftovers" }),
  meal("mp-3", 3, "r-lasagne", { cook_user_id: AVA }),
  meal("mp-4", 4, null, { label: "Out" }),
  meal("mp-5", 5, "r-lasagne", { cook_user_id: AVA }),
  meal("mp-5b", 5, "r-banana", { role: "dessert", position: 1, cook_user_id: MIA }),
];

/** Red every Tuesday, yellow and green on alternate Tuesdays. */
export const binStreams: BinStream[] = [
  { ...base, ...who, id: "bin-red", name: "Rubbish", lid: "red", weekday: 2, every_weeks: 1, anchor_date: day(1), sort_order: 0 },
  { ...base, ...who, id: "bin-yellow", name: "Recycling", lid: "yellow", weekday: 2, every_weeks: 2, anchor_date: day(1), sort_order: 1 },
  { ...base, ...who, id: "bin-green", name: "Garden", lid: "green", weekday: 2, every_weeks: 2, anchor_date: day(8), sort_order: 2 },
];
export const binPlans: BinPlan[] = [
  { ...base, ...who, id: "bin-plan", remind_at: "13:00", push_at: "21:00", rotation: [NOA, AVA, MIA], rotation_anchor: day(1), out_for: null, out_by: null, timezone: "Australia/Melbourne", setup_source: "council" },
];

const care = (id: string, suggestion_id: string | null, title: string, area: CareJob["area"], room: string | null, every_n: number, every_unit: CareJob["every_unit"], next_due: string | null, extra: Partial<CareJob> = {}): CareJob => ({
  ...base, ...who, id, title, area, room, suggestion_id, state: "active", every_n, every_unit, season_month: null, next_due, last_done: null, assigned_to: null, remind: true, remind_days_before: 3, notes: null, done_log: [], ...extra,
});
/** A done log: each entry n days ago by who, against a due date `late` days before it. */
const done = (...entries: [number, string, number][]): Pick<CareJob, "done_log" | "last_done"> => {
  const log = entries.map(([ago, by, late]) => ({ on: day(-ago), by, prev_due: day(-ago - late) }));
  return { done_log: log, last_done: log.at(-1)?.on ?? null };
};
export const careJobs: CareJob[] = [
  care("cj-smoke", "smoke-alarm-test", "Test smoke alarms", "safety", "Whole house", 6, "month", day(-2), { assigned_to: NOA, ...done([366, NOA, 0], [184, NOA, 3]) }),
  care("cj-aircon", "aircon-filter", "Clean aircon filters", "climate", "Living", 3, "month", day(4), done([272, AVA, 0], [180, NOA, 12], [86, AVA, 1])),
  care("cj-gutters", "gutters", "Clear the gutters", "outside", "Roof", 6, "month", day(19), { assigned_to: AVA, ...done([345, AVA, 2], [162, AVA, 0]) }),
  care("cj-dishwasher", null, "Clean the dishwasher filter", "kitchen", "Kitchen", 1, "month", day(9), done(...[300, 266, 240, 205, 175, 150, 118, 85, 52, 21].map((ago, i): [number, string, number] => [ago, i % 3 ? NOA : MIA, i % 4 ? 0 : 2]))),
  care("cj-service", "aircon-service", "Service the air conditioner", "climate", "Whole house", 1, "year", day(40)),
];

const check = (id: string, title: string, kind: string, every_n: number, every_unit: HealthCheck["every_unit"], next_due: string, last_done: string | null, extra: Partial<HealthCheck> = {}): HealthCheck => ({
  ...base, ...who, id, title, kind, person_name: null, state: "active", every_n, every_unit, next_due, last_done, booked_on: null, booked_time: null, remind: true, remind_days_before: 21, done_log: [], notes: null, private: true, shared_with: [], ...extra,
});
/** Ava's own checks, the one Noa shares with Ava, and a child's with no account. Only the live demo and the demo account get them. */
export const healthChecks: HealthCheck[] = [
  check("hc-checkup", "Yearly checkup", "checkup", 1, "year", day(-12), day(-377)),
  check("hc-dentist", "Dentist", "dentist", 6, "month", day(21), day(-161), { shared_with: [NOA] }),
  check("hc-eyes", "Eye test", "eyes", 2, "year", day(100), day(-630), { created_by: NOA, shared_with: [AVA] }),
  check("hc-leo-dentist", "Dentist", "dentist", 6, "month", day(102), day(-80), { person_name: "Leo", private: false }),
  check("hc-blood", "Blood work", "blood", 1, "year", day(165), day(-200)),
];
const thisMonday = new Date(`${day(0)}T12:00`).getDay() === 0 ? -6 : 1 - new Date(`${day(0)}T12:00`).getDay();
const workout = (id: string, kind: string, on: number, minutes: number, distance_m: number | null): HealthWorkout => ({ ...base, id, user_id: AVA, kind, day: day(on), started_at: null, minutes, distance_m, source: "hand" });
/** Ava's own week so far and the one before, with a total a day for steps and sleep. */
export const healthWorkouts: HealthWorkout[] = [
  workout("hw-swim", "swim", thisMonday, 27, 1000),
  workout("hw-gym", "gym", thisMonday + 1, 48, null),
  workout("hw-run", "run", 0, 31, 5200),
  workout("hw-run-before", "run", thisMonday - 2, 34, 5600),
  workout("hw-gym-before", "gym", thisMonday - 5, 50, null),
].filter((w) => w.day <= day(0));
export const healthDays: HealthDay[] = [8120, 9040, 7300, 10480, 6240, 9900, 8800].map((steps, i) => ({ ...base, id: `hd-${i}`, user_id: AVA, day: day(-i), steps, sleep_minutes: 410 + ((i * 37) % 60) }));

/** The blood work's referral and its clinic. */
export const bloodReferral = doc("d-referral", "Referral, Dr Chen", "medical", { expiry_date: day(42), private: true, created_at: at(-20, "10:00"), updated_at: at(-20, "10:00") });
export const bloodReferralLink: DocumentLink = { id: "dl-referral", document_id: "d-referral", group_id: GROUP, entity_type: "health_check", entity_id: "hc-blood", link_role: null, created_at: STAMP };
export const clinic: Contact = { ...base, ...who, id: "ct-clinic", name: "Northside Pathology", role: "Pathology", country: "AU", phone: "0355501234", email: null, office: "Brunswick", notes: null, private: false };
export const clinicLink: ContactLink = { ...base, ...who, id: "cl-clinic", contact_id: "ct-clinic", entity_type: "health_check", entity_id: "hc-blood" };

/** Ava is on step 4 of the lasagne, with the bake timer running. */
export const cookSessions: CookSession[] = [
  {
    ...base,
    id: "cook-lasagne",
    user_id: AVA,
    recipe_id: "r-lasagne",
    step: 3,
    timers: [{ id: "tm-bake", step: 3, index: 0, label: "Bake", seconds: 40 * 60, endsAt: at(0, "14:27"), pausedRemaining: null, deviceId: null }],
    started_at: at(0, "13:20"),
  },
];

// ── Assembled ────────────────────────────────────────────────────────────────
const byId = <T extends { id: string }>(rows: T[]) => Object.fromEntries(rows.map((r) => [r.id, r]));

export interface Household {
  group: Group;
  groupMembers: GroupMember[];
  memberProfiles: typeof memberProfiles;
  userSettings: UserSettings;
  currentUserId: string;
  /** Group stores, by collection: rows keyed by id. */
  stores: Record<string, Record<string, unknown>>;
  /** Plain Supabase tables the pages still query directly, by table. */
  tables: Record<string, unknown[]>;
}

export const HOUSEHOLD: Household = {
  group,
  groupMembers,
  memberProfiles,
  userSettings,
  currentUserId: AVA,
  stores: {
    household_tasks: byId(tasks),
    checklists: byId(checklists),
    checklist_task_items: byId(checklistItems),
    grocery_items: byId(groceries),
    loyalty_cards: byId(loyaltyCards),
    reward_schemes: byId(rewardSchemes),
    reward_partners: byId(rewardPartners),
    reward_perks: byId(rewardPerks),
    cost_items: byId(costItems),
    documents: byId(documents),
    events: byId(events),
    recipes: byId(recipes),
    recipe_ingredients: byId(recipeIngredients),
    shopper_wants: byId(shopperWants),
    shopper_offers: byId(shopperOffers),
    shopper_price_snapshots: byId(shopperSnapshots),
    shopper_searches: byId([scoutSearch]),
    setup_items: byId(setupItems),
    apartments: byId(apartments),
    appointments: byId(appointments),
    checklist_items: byId(searchChecklist),
    occasions: byId(occasions),
    gift_ideas: byId(giftIdeas),
    wishlist_items: byId(wishlistItems),
    meal_plan_entries: byId(mealPlan),
    bin_streams: {},
    bin_plans: {},
    bin_changes: {},
    care_jobs: byId(careJobs),
    insurance_policies: byId(insurancePolicies),
    cook_sessions: {},
  },
  tables: {
    document_links: documentLinks,
    document_folders: [],
    household_tasks: tasks,
    grocery_sessions: [],
    group_modules: [],
  },
};

/** Rows the scene swaps in before the stores are opened. */
export function seed(overrides: Partial<Record<string, unknown[]>>) {
  for (const [collection, rows] of Object.entries(overrides)) {
    if (rows) HOUSEHOLD.stores[collection] = byId(rows as { id: string }[]);
  }
}

/** Rows the scene puts in a plain table before the page queries it. */
export function seedTable(table: string, rows: unknown[]) {
  HOUSEHOLD.tables[table] = rows;
}

/** A comment on the plumber to-do that tags Noa (HOUP-876): the Work together story. */
export const plumberTagComment = {
  id: "cm-plumber-noa",
  household_task_id: "t-plumber",
  user_id: AVA,
  content: "@Noa can you let him in on Monday? I am at work till 6.",
  mentions: [NOA],
  created_at: minutesAgo(2),
};

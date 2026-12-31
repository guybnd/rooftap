// Privacy gateway (HOUP-868, gateway audit). Who may see a row of a household
// table, written once. The app's screens, the server's helpers and the
// Assistant's tools (apps/web/src/lib/mcp/tool-data.ts) all ask canSee or
// visibleTo here instead of writing `!(x.private && x.owner !== me)` by hand,
// so a change to a rule (a new "Just me" kind, a shared device) is made once.
//
// These rules repeat what the database's row-level security already does for
// a person in the app. They matter where RLS can't help: the server's admin
// client, the Assistant's shared household chat, a synced store that still
// holds a row another member just made private. privacy-gateway.test.ts holds
// the rule; tool-data.test.ts checks each rule against its table's columns.

/** Who may see a table's rows, beyond being in the household. */
export type PrivacyRule =
  /** Every member sees every row. */
  | { kind: 'household' }
  /** A row marked private ("Just me") is only for the member in `owner`, and for the members in `shared` when its table has that list. */
  | { kind: 'private'; owner: 'assigned_to' | 'created_by' | 'uploaded_by' | 'private_to'; shared?: 'shared_with' }
  /** A row is hidden from the members in `hidden_from` (a surprise). */
  | { kind: 'kept' }
  /** Each row is one member's own, in `owner`. */
  | { kind: 'own'; owner: 'user_id' };

const HOUSEHOLD = { kind: 'household' } as const;
const KEPT = { kind: 'kept' } as const;

/**
 * Every household table whose rows some members may not see, plus the plain
 * household tables the Assistant's tools reach. A new table gets its line
 * here, with the rule its RLS policy has.
 */
export const TABLE_PRIVACY = {
  apartments: HOUSEHOLD,
  asset_links: HOUSEHOLD,
  appointments: HOUSEHOLD,
  bin_changes: HOUSEHOLD,
  bin_plans: HOUSEHOLD,
  bin_streams: HOUSEHOLD,
  care_jobs: HOUSEHOLD,
  /** Seen with their list: read one only for a list already let through. */
  checklist_task_items: HOUSEHOLD,
  checklist_template_items: HOUSEHOLD,
  checklist_templates: HOUSEHOLD,
  /** As private as the to-do it hangs on; the database sets both columns. */
  checklists: { kind: 'private', owner: 'private_to' },
  contact_links: HOUSEHOLD,
  contacts: { kind: 'private', owner: 'created_by' },
  cook_sessions: { kind: 'own', owner: 'user_id' },
  cost_documents: { kind: 'private', owner: 'uploaded_by' },
  cost_items: HOUSEHOLD,
  document_folders: HOUSEHOLD,
  document_links: HOUSEHOLD,
  documents: { kind: 'private', owner: 'uploaded_by' },
  events: { kind: 'private', owner: 'created_by' },
  gift_ideas: KEPT,
  grocery_items: { kind: 'private', owner: 'assigned_to' },
  household_task_comments: HOUSEHOLD,
  household_tasks: { kind: 'private', owner: 'assigned_to' },
  ingredient_aliases: HOUSEHOLD,
  insurance_policies: { kind: 'private', owner: 'created_by' },
  insurance_policy_comments: HOUSEHOLD,
  loyalty_cards: { kind: 'private', owner: 'created_by' },
  meal_plan_entries: HOUSEHOLD,
  occasions: KEPT,
  place_rent_months: HOUSEHOLD,
  places: HOUSEHOLD,
  recipe_ingredients: HOUSEHOLD,
  recipe_staples: HOUSEHOLD,
  recipes: HOUSEHOLD,
  reward_partners: HOUSEHOLD,
  reward_perks: HOUSEHOLD,
  reward_schemes: HOUSEHOLD,
  setup_items: { kind: 'private', owner: 'assigned_to' },
  shopper_searches: KEPT,
  shopper_wants: KEPT,
  wishlist_items: HOUSEHOLD,
  cars: HOUSEHOLD,
  health_workouts: { kind: 'own', owner: 'user_id' },
  health_days: { kind: 'own', owner: 'user_id' },
  health_checks: { kind: 'private', owner: 'created_by', shared: 'shared_with' },
  // new-module:privacy-table (scripts/new-module.mjs adds above this line)
} as const satisfies Record<string, PrivacyRule>;

export type PrivacyTable = keyof typeof TABLE_PRIVACY;

/** The person looking. `shared`: the household's shared chat or a shared device, which everyone reads. */
export interface PrivacyViewer {
  userId: string | null | undefined;
  shared?: boolean;
}

/** The rule a table's rows follow. */
export function privacyRule(table: PrivacyTable): PrivacyRule {
  return TABLE_PRIVACY[table];
}

/** Whether this person may see (and so change) a row of the table. */
export function canSee(table: PrivacyTable, item: object, viewer: PrivacyViewer): boolean {
  const row = item as Record<string, unknown>;
  const rule: PrivacyRule = TABLE_PRIVACY[table];
  switch (rule.kind) {
    case 'household':
      return true;
    case 'private':
      if (!row.private) return true;
      if (viewer.shared || !viewer.userId) return false;
      return row[rule.owner] === viewer.userId || (!!rule.shared && ((row[rule.shared] as string[] | null | undefined) ?? []).includes(viewer.userId));
    case 'kept': {
      const kept = (row.hidden_from as string[] | null | undefined) ?? [];
      if (viewer.shared) return kept.length === 0;
      return !viewer.userId || !kept.includes(viewer.userId);
    }
    case 'own':
      return row[rule.owner] === viewer.userId;
  }
}

/** A filter for rows of the table this person may see: `rows.filter(visibleTo('events', me))`. */
export function visibleTo<T extends object>(table: PrivacyTable, viewer: PrivacyViewer | string | null | undefined): (row: T) => boolean {
  const who: PrivacyViewer = typeof viewer === 'object' && viewer !== null ? viewer : { userId: viewer };
  return (row) => canSee(table, row, who);
}

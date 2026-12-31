// Server features: what a self-hosted server is too old for.
//
// The store app follows `main` through OTA updates, but a self-hosted server
// only changes when its owner pulls and rebuilds (.docs/self-hosting.md). So
// the app can be newer than the server it talks to, and new app code would
// call a table or API route that server doesn't have yet. The server reports
// its schema version (the newest file in supabase/migrations/ it was built
// from) in /api/public-config, and every feature that needs something newer
// than the 1.0.0 baseline is listed here with the migration it needs. Surfaces
// gate on `useModules().server(id)`, and a module with `minSchema` drops out
// of the offered list like a module the server doesn't offer, so the "no
// trace" rules in .docs/modules.md apply unchanged.
//
// Adding a feature that needs a new migration or API route: add an entry
// naming the migration that ships with it, and gate the surface on it.
// apps/web's server-features test checks every entry names a real migration.

/**
 * The schema 1.0.0 shipped with. A server that doesn't report a version
 * predates this file, so it is treated as this baseline.
 */
export const SCHEMA_BASELINE = '20261020010000_documents_bucket_50mb';

export interface ServerFeatureDef {
  /** The migration (file name without .sql) the feature needs. */
  minSchema: string;
  /** What updating adds, read mid-sentence in the Settings > Modules note (lower case). */
  label: string;
}

export const SERVER_FEATURES = {
  'mcp.connected-apps': {
    minSchema: '20261020050000_mcp_oauth',
    label: 'connecting AI assistants by signing in',
  },
  'shopper.source-switches': {
    minSchema: '20261021050000_shopper_source_switches',
    label: 'switching Shopper price sources on and off',
  },
  'ai.household-keys': {
    minSchema: '20261021061000_household_ai_keys',
    label: "using your household's own AI key",
  },
  'shopper.scout': {
    minSchema: '20261021080000_shopper_scout',
    label: 'Scout, AI research for things you want to buy',
  },
  'assistant.reply-notifications': {
    minSchema: '20261021090000_assistant_reads',
    label: 'notifications when the assistant answers',
  },
  'assistant.home-assistant': {
    minSchema: '20261021120000_assistant_home_assistant',
    label: 'connecting the assistant to Home Assistant',
  },
  'shopper.scout-thread': {
    minSchema: '20261022070000_shopper_scout_thread',
    label: 'asking Scout about its picks and changing a search',
  },
  'assistant.archive': {
    minSchema: '20261022093000_archive_chats_and_scout',
    label: 'archiving assistant chats and taking back a delete',
  },
  'shopper.scout-archive': {
    minSchema: '20261022093000_archive_chats_and_scout',
    label: 'archiving and deleting Scout searches',
  },
  'connectors.up-bank': {
    minSchema: '20261022120000_up_bank',
    label: 'connecting your Up Bank account',
  },
  'connectors.up-bank-links': {
    minSchema: '20261022123000_bank_links',
    label: 'Up balances and linking payments to costs',
  },
  'connectors.up-bank-sharing': {
    minSchema: '20261022130000_bank_share_mode',
    label: 'sharing only your joint Up accounts',
  },
  'connectors.up-bank-auto': {
    minSchema: '20261022140000_bank_auto_costs',
    label: 'filing joint Up payments as costs',
  },
  'connectors.up-bank-digest': {
    minSchema: '20261022150000_bank_weekly_digest',
    label: 'the weekly money digest',
  },
  'costs.redesign': {
    minSchema: '20261022170000_cost_redesign',
    label: 'archiving costs, future prices and an Income category',
  },
  'costs.archive-day': {
    minSchema: '20261223170000_cost_archive_day',
    label: 'keeping an archived cost in the months before it ended',
  },
  'costs.insight-marks': {
    minSchema: '20261023030000_money_insight_marks',
    label: 'hiding money insights and keeping subscriptions',
  },
  'costs.money-summaries': {
    minSchema: '20261023040000_money_summaries',
    label: 'weekly and monthly money summaries from the assistant',
  },
  'screen-panels': {
    minSchema: '20261204120000_screen_panels',
    label: 'keeping your choice of dashboard panels',
  },
  'costs.recent-spend': {
    minSchema: '20261024050000_costs_recent_spend',
    label: 'keeping your recent spending windows on the Costs card',
  },
  'costs.quick-move': {
    minSchema: '20261023080000_payment_cost_category',
    label: 'moving a shop or one payment to another Costs category',
  },
  'recipes.steps': {
    minSchema: '20261023160000_recipe_steps',
    label: 'recipe steps with timers',
  },
  'recipes.cook': {
    minSchema: '20261023170000_cook_sessions',
    label: 'cooking several recipes at once, with timers',
  },
  'recipes.scan-match': {
    minSchema: '20261023180000_recipe_scan_match',
    label: 'recipe staples, and scans that remember your answers',
  },
  'recipes.to-try': {
    minSchema: '20261024070000_recipes_to_try',
    label: 'a To try list for recipes',
  },
  'recipes.photos': {
    minSchema: '20261206050000_recipe_photos',
    label: 'pictures for recipes',
  },
  'recipes.nutrition': {
    minSchema: '20261231050000_recipe_nutrition',
    label: 'calories and protein on recipes',
  },
  'meals.multi-dish': {
    minSchema: '20261023190000_meal_plan_dishes',
    label: 'several dishes on one night in the meal plan',
  },
  'occasions.calendar': {
    minSchema: '20261023200000_occasions_on_calendar',
    label: 'choosing which occasions show on the calendar',
  },
  'shopper.keep-from': {
    minSchema: '20261023220000_scout_keep_from',
    label: 'keeping Scout searches and watches from someone',
  },
  'connectors.bank-import': {
    minSchema: '20261028140000_bank_csv_import',
    label: 'importing bank statements',
  },
  'tasks.repeat-rules': {
    minSchema: '20261029220000_task_repeat_rule',
    label: 'repeating tasks on calendar dates, like the 1st of every month',
  },
  'assistant.helpers': {
    minSchema: '20261108020000_assistant_helpers',
    label: 'helper chats for single modules, such as the Groceries helper',
  },
  'assistant.shared-helpers': {
    minSchema: '20261108030000_shared_helper_chats',
    label: 'helper chats the whole household shares, and notes for each helper',
  },
  'calendar.event-assignee': {
    minSchema: '20261109040000_event_assignee',
    label: 'choosing who a calendar event is for',
  },
  'household.assignees': {
    minSchema: '20261110040000_task_event_assignees',
    label: 'putting several people on one to-do or event',
  },
  'insurance.two-countries': {
    minSchema: '20261130030000_insurance_two_countries',
    label: 'insurance in more than one country, review statuses and who a policy covers',
  },
  'insurance.adopt-cost-line': {
    minSchema: '20261204080000_insurance_adopt_cost_line',
    label: 'an insurance policy taking over a Costs line you already have',
  },
  'household.invite-links': {
    minSchema: '20261110050000_invite_links_and_account_deletion',
    label: 'inviting people with a link or QR code',
  },
  'account.delete': {
    minSchema: '20261110050000_invite_links_and_account_deletion',
    label: 'deleting your account in the app',
  },
  'tasks.default-private': {
    minSchema: '20261130160000_tasks_default_private',
    label: 'starting new to-dos as Just me',
  },
  'notify.morning-summary': {
    minSchema: '20261207100000_morning_summary',
    label: 'a morning summary of your day',
  },
  'documents.entity-files': {
    minSchema: '20261211040000_document_links_tasks_policies',
    label: 'files on to-dos and insurance policies',
  },
  'comments.mentions': {
    minSchema: '20261211130000_comment_mentions',
    label: 'tagging people in comments',
  },
  'documents.just-me': {
    minSchema: '20261211150000_just_me_files',
    label: 'keeping a file to yourself (Just me)',
  },
  'household.waiting-on': {
    minSchema: '20261211160000_updates_waiting_on',
    label: 'waiting on someone, and dated updates, on to-dos and insurance policies',
  },
  'comments.reads': {
    minSchema: '20261211170000_comment_reads',
    label: 'new comments marked until you read them',
  },
  'mcp.app-access': {
    minSchema: '20261223083000_app_access',
    label: 'choosing what each connected app may do',
  },
  'documents.folder-looks': {
    minSchema: '20261223090000_folder_looks_and_pins',
    label: 'choosing a folder\'s picture and colour',
  },
  'documents.pins': {
    minSchema: '20261223090000_folder_looks_and_pins',
    label: 'pinning files to the top of Documents',
  },
  // The route has no migration of its own; it ships right after this one.
  'documents.tidy': {
    minSchema: '20261223176000_deleted_recipe_leaves_groceries',
    label: 'tidying the files you already have',
  },
  'household.leave': {
    minSchema: '20261223173000_leave_and_hand_over_household',
    label: 'leaving a home, and making someone else its owner',
  },
  'shopper.price-alerts': {
    minSchema: '20261223172000_price_alert',
    label: 'a notification when a price you watch drops to your target',
  },
  'settings.time-zone-choice': {
    minSchema: '20261223150000_days_and_reminders',
    label: 'keeping the time zone you pick',
  },
  'health.activity': {
    minSchema: '20261231030000_health_activity',
    label: 'keeping your workouts in Health',
  },
  'health.phone': {
    minSchema: '20261231060000_health_disconnected_at',
    label: 'reading workouts, steps and sleep from your phone',
  },
} as const satisfies Record<string, ServerFeatureDef>;

export type ServerFeatureId = keyof typeof SERVER_FEATURES;

/**
 * The server's schema as the client knows it:
 * - undefined: not known yet (no config loaded). Everything counts as
 *   supported, so the official server never flashes features away on a cold
 *   start; the same optimism as unknown module rows.
 * - null: the server answered without a version, so it predates this file.
 * - a migration name: what the server was built from.
 */
export type ServerSchema = string | null | undefined;

// Migration names start with a 14-digit UTC timestamp, so comparing those
// orders them; the rest of the name is ignored.
function stamp(version: string): string {
  return version.slice(0, 14);
}

/** Whether a server on `schema` has everything a feature needing `minSchema` uses. */
export function schemaAtLeast(schema: ServerSchema, minSchema: string): boolean {
  if (schema === undefined) return true;
  return stamp(schema ?? SCHEMA_BASELINE) >= stamp(minSchema);
}

export function serverSupports(id: ServerFeatureId, schema: ServerSchema): boolean {
  return schemaAtLeast(schema, SERVER_FEATURES[id].minSchema);
}

/** Features this server is too old for, for the "update your server" note. */
export function missingServerFeatures(schema: ServerSchema): ServerFeatureDef[] {
  return (Object.values(SERVER_FEATURES) as ServerFeatureDef[]).filter((f) => !schemaAtLeast(schema, f.minSchema));
}

/** The Settings > Modules line for a server that's behind; same copy on both platforms. */
export function serverUpdateNote(adds: readonly Pick<ServerFeatureDef, 'label'>[]): string {
  return `This server runs an older version of Rooftap. Updating it adds: ${adds.map((f) => f.label).join(', ')}.`;
}

/** The newest migration among `.sql` file names, without the extension; null if none. */
export function newestMigration(fileNames: readonly string[]): string | null {
  const versions = fileNames.filter((f) => f.endsWith('.sql')).map((f) => f.slice(0, -'.sql'.length));
  if (versions.length === 0) return null;
  return versions.sort()[versions.length - 1];
}

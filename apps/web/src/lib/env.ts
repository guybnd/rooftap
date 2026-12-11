// The one place the web app reads its settings from the environment
// (HOUP-860, gateway audit). Every other file asks `appEnv`, so a move to
// another host, a secrets manager or a new name for a setting changes only
// this file. `env-reads.test.ts` fails any other `process.env` read in src.
//
// Each setting is a getter, not a value copied at load, so a setting changed
// at run time (tests, the demo reset's time zone) is always read fresh.
// `NEXT_PUBLIC_*` settings are written out in full on purpose: Next.js only
// puts a public setting into the browser bundle where it sees the literal
// `process.env.NEXT_PUBLIC_X`. `process.env.NODE_ENV` stays a plain read
// wherever it is used, since the bundler folds it into a constant.

export const appEnv = {
  // Public: built into the browser bundle.
  get NEXT_PUBLIC_SUPABASE_URL() { return process.env.NEXT_PUBLIC_SUPABASE_URL; },
  get NEXT_PUBLIC_SUPABASE_ANON_KEY() { return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY; },
  get NEXT_PUBLIC_MAPBOX_TOKEN() { return process.env.NEXT_PUBLIC_MAPBOX_TOKEN; },
  get NEXT_PUBLIC_VAPID_PUBLIC_KEY() { return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY; },

  // Server only: undefined in the browser.
  get ALLOW_AUTH_BYPASS() { return process.env.ALLOW_AUTH_BYPASS; },
  get APP_DOWNLOAD_URL() { return process.env.APP_DOWNLOAD_URL; },
  get ASSISTANT_MODEL_PRICES() { return process.env.ASSISTANT_MODEL_PRICES; },
  get BYPASS_PASSWORD() { return process.env.BYPASS_PASSWORD; },
  get BYPASS_USERNAME() { return process.env.BYPASS_USERNAME; },
  get CRON_SECRET() { return process.env.CRON_SECRET; },
  get FEEDBACK_GITHUB_REPO() { return process.env.FEEDBACK_GITHUB_REPO; },
  get FEEDBACK_GITHUB_TOKEN() { return process.env.FEEDBACK_GITHUB_TOKEN; },
  get GOOGLE_CLIENT_ID() { return process.env.GOOGLE_CLIENT_ID; },
  get GOOGLE_CLIENT_SECRET() { return process.env.GOOGLE_CLIENT_SECRET; },
  get HOMEUP_APP_RUNTIME() { return process.env.HOMEUP_APP_RUNTIME; },
  get HOMEUP_APP_VERSION() { return process.env.HOMEUP_APP_VERSION; },
  get HOMEUP_MODULES() { return process.env.HOMEUP_MODULES; },
  get HOMEUP_SCHEMA_VERSION() { return process.env.HOMEUP_SCHEMA_VERSION; },
  get HOUSEHOLD_KEYS_SECRET() { return process.env.HOUSEHOLD_KEYS_SECRET; },
  get PUSH_NOTIFY_SECRET() { return process.env.PUSH_NOTIFY_SECRET; },
  get ROOFTAP_APP_RELEASES() { return process.env.ROOFTAP_APP_RELEASES; },
  get ROOFTAP_BILLING() { return process.env.ROOFTAP_BILLING; },
  get ROOFTAP_CRASH_REPORTS() { return process.env.ROOFTAP_CRASH_REPORTS; },
  get ROOFTAP_CRASH_UPSTREAM() { return process.env.ROOFTAP_CRASH_UPSTREAM; },
  get ROOFTAP_LEGAL_LINKS() { return process.env.ROOFTAP_LEGAL_LINKS; },
  get ROOFTAP_MEMBER_EMAIL_ACCOUNTS() { return process.env.ROOFTAP_MEMBER_EMAIL_ACCOUNTS; },
  get ROOFTAP_PRIVACY_URL() { return process.env.ROOFTAP_PRIVACY_URL; },
  get ROOFTAP_SERVER_UPDATES() { return process.env.ROOFTAP_SERVER_UPDATES; },
  get ROOFTAP_TERMS_URL() { return process.env.ROOFTAP_TERMS_URL; },
  get ROOFTAP_TESTER_GROUP_URL() { return process.env.ROOFTAP_TESTER_GROUP_URL; },
  get ROOFTAP_UPDATER_DIR() { return process.env.ROOFTAP_UPDATER_DIR; },
  get SERVER_OPERATOR_EMAILS() { return process.env.SERVER_OPERATOR_EMAILS; },
  get SHOPPER_HTTP_SOURCES() { return process.env.SHOPPER_HTTP_SOURCES; },
  get SHOPPER_SOURCES_DISABLED() { return process.env.SHOPPER_SOURCES_DISABLED; },
  get SUPABASE_PUBLIC_URL() { return process.env.SUPABASE_PUBLIC_URL; },
  get SUPABASE_SERVICE_ROLE_KEY() { return process.env.SUPABASE_SERVICE_ROLE_KEY; },
  get SYNC_CONTRACT_SERVICE_KEY() { return process.env.SYNC_CONTRACT_SERVICE_KEY; },
  get SYNC_CONTRACT_SUPABASE_URL() { return process.env.SYNC_CONTRACT_SUPABASE_URL; },
  get TZ() { return process.env.TZ; },
  get VAPID_PRIVATE_KEY() { return process.env.VAPID_PRIVATE_KEY; },
  get VAPID_SUBJECT() { return process.env.VAPID_SUBJECT; },

  // Set by the host (Vercel). Ask lib/hosting/build-info.ts, not these.
  get VERCEL() { return process.env.VERCEL; },
  get VERCEL_GIT_COMMIT_SHA() { return process.env.VERCEL_GIT_COMMIT_SHA; },
};

/** A setting whose name is only known at run time (the admin key list). */
export function envValue(key: string): string | undefined {
  return process.env[key];
}

/** The whole environment, for helpers that take a settings record (and tests that pass their own). */
export function envRecord(): Record<string, string | undefined> {
  return process.env;
}

/** Sets the process's local time zone, or puts it back to the default when given undefined. */
export function setProcessTimeZone(zone: string | undefined): void {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
}

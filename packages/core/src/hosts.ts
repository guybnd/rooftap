// The outside addresses Rooftap's own code is built with (HOUP-860, gateway
// audit). Moving the hosted service, or the push relay, changes this file
// only. apps/web outside-hosts.test.ts fails these addresses written anywhere else in the
// apps or packages.
//
// The Edge Functions (Deno) can't import core: supabase/functions keeps its
// own copy of the push address, which that test checks matches.

/** The hosted Rooftap service: the phone's Official server, the landing page's web app, the crash upstream. */
export const OFFICIAL_SERVER_ORIGIN = 'https://homeup.vercel.app';

/** Expo's push relay, which hands phone pushes to Firebase (Android) and APNs (iOS). */
export const EXPO_PUSH_SEND_URL = 'https://exp.host/--/api/v2/push/send';

// Outside services' API addresses (HOUP-862). Each is imported only by that
// service's gateway (apps/web/src/lib/gateways/, or core's key checks), which
// outside-hosts.test.ts enforces, so a swap of provider changes one gateway.

/** Mapbox: geocoding, directions, static maps, key check. Gateway: apps/web lib/gateways/maps.ts. */
export const MAPBOX_API = 'https://api.mapbox.com';
/** Open-Meteo forecasts (no key). Gateway: core weather-tips.ts openMeteoForecastUrl (Deno twin in supabase/functions/_shared/event-forecast.ts). */
export const OPEN_METEO_API = 'https://api.open-meteo.com';
/** Google sign-in tokens and Calendar. Gateway: apps/web lib/google-calendar.ts (Deno twin in supabase/functions/_shared). */
export const GOOGLE_OAUTH_API = 'https://oauth2.googleapis.com';
export const GOOGLE_CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
/** The Calendar scopes Rooftap asks for when a person connects Google Calendar. */
export const GOOGLE_CALENDAR_SCOPES =
  'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.calendars';
/** GitHub: feedback and crash issues, release lookups. Gateway: apps/web lib/gateways/github.ts. */
export const GITHUB_API = 'https://api.github.com';
/** OpenStreetMap's Overpass mirrors, tried in order. Gateway: apps/web lib/gateways/overpass.ts. */
export const OVERPASS_ENDPOINTS: readonly string[] = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
];
/** Google search results: Serper and SerpApi. Gateway: apps/web lib/gateways/web-search.ts. */
export const SERPER_API = 'https://google.serper.dev';
export const SERPAPI_API = 'https://serpapi.com';
/** ScraperAPI, for listing pages that block plain fetches. Gateway: apps/web lib/gateways/web-search.ts. */
export const SCRAPER_API = 'https://api.scraperapi.com';
/** Telegram's bot API. Gateway: apps/web lib/assistant/telegram.ts. */
export const TELEGRAM_API = 'https://api.telegram.org';
/** Up Bank. Gateway: core modules/costs/up-bank.ts (UP_API_BASE), called by apps/web lib/up-bank.ts. */
export const UP_API = 'https://api.up.com.au/api/v1';

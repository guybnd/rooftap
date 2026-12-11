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

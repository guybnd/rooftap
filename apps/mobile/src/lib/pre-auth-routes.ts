// HOUP-177: screens reachable with no server/session — root layout hides the
// persistent tab bar on these, and useAuthGuard must never redirect to
// /login while already on one (that would loop). Single source of truth so
// the two consumers can't drift out of sync with each other.
// HOUP-193: /callback is reachable with no session by definition (it's the
// screen waiting for one to land) — without it here, useAuthGuard's
// onAuthStateChange fires its immediate INITIAL_SESSION event with session:
// null the instant the screen mounts and bounces straight to /login before
// the OAuth tokens are even parsed.
// /signup makes an account with no session yet.
// /dev-sign-in waits for a session from an adb link (dev variant only).
// /dev-bench draws made-up rows for speed runs (dev and perf variants only).
export const PRE_AUTH_ROUTES = ['/server-picker', '/login', '/callback', '/signup', '/dev-sign-in', '/dev-bench'];

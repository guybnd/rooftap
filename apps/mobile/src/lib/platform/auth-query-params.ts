// Phone platform gateway (HOUP-869). The app reaches the platform's own services
// (updates, push, app info, links) only through lib/platform/, so moving off a
// provider changes these files and nothing else (platform-gateway.test.ts).
// Kept apart from auth-session.ts: the callback screen needs only this helper,
// not the whole sign-in session module.
export { getQueryParams } from 'expo-auth-session/build/QueryParams';

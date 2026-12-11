// The web app's client for its own server (HOUP-864, gateway audit): the
// page's own origin and the cookie session, through core's createApiClient,
// the same client the phone uses. Browser calls to /api go through `api`,
// so each one times out and fails with the server's own message.
// api-calls.test.ts fails a raw fetch to /api anywhere else in the web app.
import { createApiClient } from "@homeup/core";

export const api = createApiClient({ origin: () => "", token: () => null });

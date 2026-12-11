// The phone's client for its Rooftap server (HOUP-864, gateway audit): the
// stored server's address and the signed-in session's token, through core's
// createApiClient. Every call to /api goes through `api`, so each one is
// signed the same way, times out and fails with the server's own message.
import { authGateway, createApiClient, type ApiFetchOptions } from '@homeup/core';
import { getCurrentSupabaseClient } from './supabase-client';
import { getStoredServer } from './server-config';

export const api = createApiClient({
  origin: async () => (await getStoredServer())?.origin ?? null,
  token: async () => (await authGateway.getSession(getCurrentSupabaseClient())).data.session?.access_token ?? null,
});

/** The server address and token, for the few calls that can't go through fetch (an upload from disk, a streamed reply). */
export async function serverSession(): Promise<{ origin: string; token: string | null }> {
  const server = await getStoredServer();
  if (!server) throw new Error('No server configured.');
  const { data } = await authGateway.getSession(getCurrentSupabaseClient());
  return { origin: server.origin, token: data.session?.access_token ?? null };
}

/** api.fetch for calls that make no sense signed out (admin and account panels): throws "Not signed in." without a token. */
export async function signedInFetch(path: string, init?: RequestInit, options?: ApiFetchOptions): Promise<Response> {
  const { token } = await serverSession();
  if (!token) throw new Error('Not signed in.');
  return api.fetch(path, init, options);
}

/** Whether `err` is the client's "No server configured." (thrown before any request is made). */
export function isNoServerError(err: unknown): boolean {
  return err instanceof Error && err.message === 'No server configured.';
}

/** The Authorization header for a token from serverSession(), or none when signed out. */
export function authHeaders(token: string | null): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** For routes that call an AI model: the server allows them 60 s (`maxDuration`), so the phone waits a little longer than that. */
export const AI_TIMEOUT_MS = 70_000;

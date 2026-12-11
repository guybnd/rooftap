// Turning push on for this phone, shared by Settings > Notifications and the
// one-time ask after sign-in (components/notification-ask.tsx): ask the OS,
// pull an Expo push token and register it with the household's server
// (/api/push/device-token, Bearer token: native has no cookie jar for the web
// origin). The registered token is kept in SecureStore so the switch survives
// restarts and turning off can DELETE the exact token.
import { authGateway } from "@homeup/core";
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import type { PushEnableResult, PushState } from '@homeup/core';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { getStoredServer } from '@/lib/server-config';

// HOUP-174: the settings hub row reads the same key for its "On/Off" value.
export const TOKEN_KEY = 'homeup.pushToken';

export async function authedFetch(path: string, init?: RequestInit): Promise<Response> {
  const server = await getStoredServer();
  if (!server) throw new Error('No server configured.');

  const supabase = getCurrentSupabaseClient();
  const {
    data: { session },
  } = await authGateway.getSession(supabase);

  return fetch(`${server.origin}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
      ...init?.headers,
    },
  });
}

export function getEasProjectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
}

/** This phone's push state, for the ask after sign-in. */
export async function readPushState(): Promise<PushState> {
  if (!getEasProjectId()) return 'unsupported';
  try {
    const [perm, token] = await Promise.all([Notifications.getPermissionsAsync(), SecureStore.getItemAsync(TOKEN_KEY)]);
    if (perm.granted && token) return 'on';
    if (!perm.granted && !perm.canAskAgain) return 'blocked';
    return 'off';
  } catch {
    return 'unsupported';
  }
}

/** Ask the OS (if needed) and register this phone. Returns the token on success. */
export async function enablePush(): Promise<PushEnableResult & { token?: string }> {
  const projectId = getEasProjectId();
  if (!projectId) return { ok: false, blocked: false, message: "Push isn't set up on this server yet." };
  try {
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) {
      return { ok: false, blocked: true, message: 'Notifications are blocked. Enable them in your device settings.' };
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const res = await authedFetch('/api/push/device-token', {
      method: 'POST',
      body: JSON.stringify({ expoPushToken: token, platform: Platform.OS }),
    });
    if (!res.ok) throw new Error(`Server responded ${res.status}`);
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    return { ok: true, token };
  } catch (err) {
    return { ok: false, blocked: false, message: err instanceof Error ? err.message : 'Could not turn on notifications.' };
  }
}

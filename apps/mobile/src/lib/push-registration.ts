// Turning push on for this phone, shared by Settings > Notifications and the
// one-time ask after sign-in (components/notification-ask.tsx): ask the OS,
// pull an Expo push token and register it with the household's server
// (/api/push/device-token, Bearer token: native has no cookie jar for the web
// origin). The registered token is kept in SecureStore so the switch survives
// restarts and turning off can DELETE the exact token.
import { Platform } from 'react-native';
import { Notifications } from '@/lib/platform/notifications';
import { SecureStore } from '@/lib/device/secure-store';
import { Constants } from '@/lib/platform/constants';
import { pushIsOn, type PushEnableResult, type PushState } from '@homeup/core';
import { api } from '@/lib/api-client';

// HOUP-174: the settings hub row reads the same key for its "On/Off" value.
export const TOKEN_KEY = 'homeup.pushToken';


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

function register(token: string): Promise<Response> {
  return api.fetch('/api/push/device-token', {
    method: 'POST',
    body: JSON.stringify({ expoPushToken: token, platform: Platform.OS }),
  });
}

/**
 * Stops pushes to this phone. `other`: the token was registered by someone
 * else than the person signed in now. The server removes a token only for its
 * own person, so it is taken over first. Answers whether there was one;
 * throws when the server could not be told, and then keeps the token to retry.
 */
export async function endPush(other = false): Promise<boolean> {
  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  if (!token) return false;
  if (other) {
    const taken = await register(token);
    if (!taken.ok) throw new Error(`Server responded ${taken.status}`);
  }
  const res = await api.fetch('/api/push/device-token', { method: 'DELETE', body: JSON.stringify({ expoPushToken: token }) });
  if (!res.ok) throw new Error(`Server responded ${res.status}`);
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  return true;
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
    const res = await register(token);
    if (!res.ok) throw new Error(`Server responded ${res.status}`);
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    pushIsOn();
    return { ok: true, token };
  } catch (err) {
    return { ok: false, blocked: false, message: err instanceof Error ? err.message : 'Could not turn on notifications.' };
  }
}

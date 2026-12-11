// Landing pad for `mobile://dev-sign-in?token_hash=...`, sent over adb by
// scripts/dev-sign-in.mjs. Dev variant only: the store app goes straight to
// Home and ignores the link. The rules and the reason live in
// lib/dev-sign-in.ts.
import * as React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Application } from '@/lib/platform/application';
import { ScreenBackground, Text } from '@homeup/ui';
import {
  OFFICIAL_SERVER_URL,
  fetchPublicConfig,
  getStoredServer,
  normalizeServerOrigin,
  storeServer,
} from '@/lib/server-config';
import { getSupabaseClient, signOut } from '@/lib/supabase-client';
import { completeDevSignIn, isDevVariant, parseDevSignInLink, sameSupabase } from '@/lib/dev-sign-in';

const TAG = '[dev-sign-in]';

export default function DevSignInScreen() {
  const allowed = isDevVariant(Application.applicationId);
  if (!allowed) return <Redirect href="/" />;
  return <DevSignIn />;
}

function DevSignIn() {
  const router = useRouter();
  const params = useLocalSearchParams<Record<string, string>>();
  const [error, setError] = React.useState<string | null>(null);
  const link = React.useMemo(() => parseDevSignInLink(params), [params]);

  React.useEffect(() => {
    let cancelled = false;
    const fail = (message: string) => {
      console.warn(`${TAG} failed: ${message}`);
      if (!cancelled) setError(message);
    };
    (async () => {
      if (!link) return fail('The link has no sign-in token.');
      let server = await getStoredServer();
      if (!server && OFFICIAL_SERVER_URL) {
        // A fresh install: use Official when the token is for it.
        const origin = normalizeServerOrigin(OFFICIAL_SERVER_URL);
        try {
          const config = await fetchPublicConfig(origin);
          if (link.supabaseUrl && !sameSupabase(config.supabaseUrl, link.supabaseUrl)) {
            return fail('The token is not for the Official server. Pick its server in the app first.');
          }
          await storeServer(origin, config);
          server = await getStoredServer();
        } catch {
          return fail('Could not reach the Official server.');
        }
      }
      if (!server) return fail('Pick a server in the app first.');
      if (link.supabaseUrl && !sameSupabase(server.config.supabaseUrl, link.supabaseUrl)) {
        return fail('This app is on another server than the token.');
      }
      const config = server.config;
      const result = await completeDevSignIn(
        () => getSupabaseClient(config),
        link,
        () => signOut(config),
      );
      if (cancelled) return;
      if (result.status === 'error') return fail(result.message);
      console.log(`${TAG} signed in as ${result.email ?? 'unknown'}`);
      router.replace('/home');
    })().catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, [link, router]);

  return (
    <ScreenBackground className="items-center justify-center px-8">
      {error ? (
        <View className="items-center gap-2">
          <Text className="text-lg font-semibold text-foreground">Dev sign-in failed</Text>
          <Text className="text-center text-muted-foreground">{error}</Text>
        </View>
      ) : (
        <ActivityIndicator />
      )}
    </ScreenBackground>
  );
}

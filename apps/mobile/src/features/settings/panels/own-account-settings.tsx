// Your own name and password, first under Settings > You.
// Web twin: apps/web/src/components/own-account-settings.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { useOwnAccount } from '@homeup/core';
import { Input, ItemFormSheet, Text, toast } from '@homeup/ui';
import { KeyRound, User } from '@homeup/ui/src/icons';
import { useDataCache } from '@/lib/data-cache';
import { getStoredServer } from '@/lib/server-config';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { SettingsActionRow } from './settings-panel';

async function authServer() {
  const stored = await getStoredServer();
  return stored && { url: stored.config.supabaseUrl, anonKey: stored.config.supabaseAnonKey };
}

export function OwnAccountSettings() {
  const { currentUserId, memberProfiles, refresh, isOnline } = useDataCache();
  const account = useOwnAccount({
    client: getCurrentSupabaseClient,
    server: authServer,
    name: (currentUserId && memberProfiles[currentUserId]?.name) || null,
    refresh,
    say: toast,
  });
  if (!account) return null;
  const { password } = account;
  return (
    <>
      <SettingsActionRow icon={User} title="Name" value={account.name} action="Edit" onPress={account.editName} disabled={!isOnline} />
      {password && (
        <>
          <SettingsActionRow icon={KeyRound} title="Password" action="Change" onPress={() => password.setOpen(true)} disabled={!isOnline} />
          <ItemFormSheet
            open={password.open}
            onOpenChange={password.setOpen}
            title="Change password"
            submitLabel="Save password"
            onSubmit={password.save}
            canSubmit={password.canSave}
            saving={password.saving}
          >
            <View className="gap-3">
              <Input
                secureTextEntry
                autoComplete="current-password"
                autoCapitalize="none"
                placeholder="Current password"
                accessibilityLabel="Current password"
                value={password.current}
                onChangeText={password.setCurrent}
              />
              <Input
                secureTextEntry
                autoComplete="new-password"
                autoCapitalize="none"
                placeholder="New password"
                accessibilityLabel="New password"
                value={password.next}
                onChangeText={password.setNext}
              />
              {password.error ? (
                <Text accessibilityRole="alert" className="text-sm text-destructive">
                  {password.error}
                </Text>
              ) : (
                <Text className="text-sm text-muted-foreground">Your other devices are signed out. This one stays signed in.</Text>
              )}
            </View>
          </ItemFormSheet>
        </>
      )}
    </>
  );
}

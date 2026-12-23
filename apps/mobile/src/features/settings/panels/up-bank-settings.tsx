// Up Bank connector: Settings > Connectors > Up Bank. Each person connects their own
// Up account with a personal access token from api.up.com.au, and chooses
// what the household sees: nothing, only their joint accounts, or everything. The token never comes back from
// the server, only its last four characters. Disconnecting removes every
// transaction read from Up. One primary action (PC).
// Web twin: apps/web/src/components/up-bank-settings.tsx.
import { View } from 'react-native';
import { Landmark } from '@homeup/ui/src/icons';
import { Button, Input, Text } from '@homeup/ui';
import {
  AUTO_COSTS_HELP,
  UP_BANK_CONNECTED_HELP,
  UP_BANK_DIGEST_HELP,
  UP_BANK_NOT_ALLOWED,
  UP_BANK_OLD_SERVER,
  UP_BANK_HELP,
  BANK_SHARE_CHOICES,
  timeAgo,
  useUpBankSettings,
} from '@homeup/core';
import { upBankApi } from '@/features/costs/up-bank-api';
import { SettingsChoiceRow, SettingsInset, SettingsPanel, SettingsSwitchRow } from './settings-panel';

export function UpBankSettings() {
  const up = useUpBankSettings(upBankApi);
  const { status, connection, busy, editing } = up;
  if (!up.supported) {
    return <SettingsPanel icon={Landmark} title="Up Bank" description={UP_BANK_OLD_SERVER} />;
  }
  if (!status) return null;
  const synced = timeAgo(connection?.lastSyncedAt);

  return (
    <SettingsPanel
      icon={Landmark}
      title="Up Bank"
      description={
        !status.allowed
          ? UP_BANK_NOT_ALLOWED
          : connection
            ? UP_BANK_CONNECTED_HELP
            : UP_BANK_HELP
      }
    >
      <View className="gap-3">
        {connection && (
          <SettingsInset>
            <View className="min-h-[52px] flex-row items-center gap-2 px-3.5 py-2.5">
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="text-sm font-medium text-foreground">
                  Connected
                </Text>
                <Text className="mt-0.5 text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                  Token ending {connection.last4} · {connection.live ? 'live' : synced ? `read ${synced.toLowerCase()}` : 'not read yet'}
                </Text>
              </View>
              {status.allowed && !editing && (
                <Button variant="ghost" size="sm" disabled={busy} className="h-11" onPress={() => up.setEditing(true)}>
                  <Text className="text-sm font-medium text-foreground">Change</Text>
                </Button>
              )}
              <Button variant="ghost" size="sm" disabled={busy} className="h-11" onPress={() => void up.disconnect()}>
                <Text className="text-sm font-medium text-foreground">Disconnect</Text>
              </Button>
            </View>
            {up.modes ? (
              BANK_SHARE_CHOICES.map((c) => (
                <SettingsChoiceRow
                  key={c.mode}
                  selected={up.shareMode === c.mode}
                  onSelect={() => up.setShareMode(c.mode)}
                  title={c.title}
                  description={c.description}
                  disabled={!status.allowed}
                />
              ))
            ) : (
              <SettingsSwitchRow
                title="Share with the household"
                description="Others in your home see your spending, and the assistant can use it when they ask."
                checked={connection.shared}
                disabled={!status.allowed}
                onChange={up.setShared}
              />
            )}
            {up.autoFiling && up.modes && connection.autoCosts !== undefined && (
              <SettingsSwitchRow
                title="File joint payments as costs"
                description={AUTO_COSTS_HELP}
                checked={connection.autoCosts}
                disabled={!status.allowed || (connection.shareMode ?? 'none') === 'none'}
                onChange={up.setAutoCosts}
              />
            )}
            {up.digest && up.modes && connection.weeklyDigest !== undefined && (
              <SettingsSwitchRow
                title="Weekly money digest"
                description={UP_BANK_DIGEST_HELP}
                checked={connection.weeklyDigest}
                disabled={!status.allowed || (connection.shareMode ?? 'none') === 'none'}
                onChange={up.setWeeklyDigest}
              />
            )}
          </SettingsInset>
        )}

        {up.showForm && (
          <View className="gap-2">
            <Input
              accessibilityLabel="Up personal access token"
              placeholder={connection ? 'New token' : 'up:yeah:…'}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              value={up.token}
              onChangeText={up.setToken}
              editable={!busy}
              className="h-11"
            />
            {connection && <Text className="px-1 text-xs text-muted-foreground">{UP_BANK_HELP}</Text>}
            <View className="flex-row gap-2">
              <Button disabled={busy || !up.token.trim()} onPress={() => void up.connect()} className="h-11 self-start px-3.5">
                <Text className="text-sm font-medium text-primary-foreground">{busy ? 'Connecting…' : connection ? 'Save' : 'Connect'}</Text>
              </Button>
              {editing && (
                <Button variant="ghost" disabled={busy} onPress={() => up.setEditing(false)} className="h-11 px-3.5">
                  <Text className="text-sm font-medium text-foreground">Cancel</Text>
                </Button>
              )}
            </View>
          </View>
        )}
        {status.allowed && !status.canStore && !connection && (
          <Text className="text-xs text-muted-foreground">{"This server isn't set up to store tokens yet (HOUSEHOLD_KEYS_SECRET)."}</Text>
        )}
        {up.error && <Text className="text-xs text-destructive">{up.error}</Text>}
      </View>
    </SettingsPanel>
  );
}

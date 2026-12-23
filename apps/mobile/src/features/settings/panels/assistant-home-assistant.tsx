// HOUP-449: Settings > Assistant > Home Assistant. Connects the assistant to
// the household's Home Assistant through its MCP Server integration, with a
// long-lived access token. Everyone sees whether it is connected; owners
// connect it, set what the assistant may do there (Read, Ask first, Act),
// switch single tools off, and disconnect. The token never comes back from
// the server, only its last four characters. One primary action (PC).
// Web twin: apps/web/src/components/assistant-home-assistant.tsx.
import { View } from 'react-native';
import { HousePlug } from '@homeup/ui/src/icons';
import { Button, Input, SegmentedControl, Text } from '@homeup/ui';
import {
  HOME_ASSISTANT_HELP,
  TRUST_OPTIONS,
  homeAssistantDescription,
  homeAssistantToolAllowed,
  homeAssistantToolLabel,
  useHomeAssistant,
  type TrustLevel,
} from '@homeup/core';
import { assistantApi } from '@/features/assistant/assistant-api';
import { SettingsInset, SettingsPanel, SettingsSwitchRow } from './settings-panel';

export function AssistantHomeAssistant() {
  const ha = useHomeAssistant(assistantApi);
  const { status, connection, owner, tools, busy, editing } = ha;
  if (!status) return null;

  return (
    <SettingsPanel
      icon={HousePlug}
      title="Home Assistant"
      description={homeAssistantDescription(status)}
    >
      <View className="gap-3">
        {connection && (
          <SettingsInset>
            <View className="min-h-[52px] flex-row items-center gap-2 px-3.5 py-2.5">
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="text-sm font-medium text-foreground">
                  Connected to {ha.host}
                </Text>
                <Text className="mt-0.5 text-xs text-muted-foreground">Token ending {connection.last4}</Text>
              </View>
              {owner && !editing && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  className="h-11"
                  onPress={ha.edit}
                >
                  <Text className="text-sm font-medium text-foreground">Change</Text>
                </Button>
              )}
              {owner && (
                <Button variant="ghost" size="sm" disabled={busy} className="h-11" onPress={() => void ha.disconnect()}>
                  <Text className="text-sm font-medium text-foreground">Disconnect</Text>
                </Button>
              )}
            </View>
            {owner && (
              <View className="gap-2 px-3.5 py-3">
                <Text className="text-sm font-medium text-foreground">What it may do</Text>
                <SegmentedControl<TrustLevel>
                  accessibilityLabel="Home Assistant access"
                  value={connection.trust}
                  options={TRUST_OPTIONS}
                  onChange={ha.setTrust}
                />
              </View>
            )}
          </SettingsInset>
        )}

        {ha.showForm && (
          <View className="gap-2">
            <Input
              accessibilityLabel="Home Assistant address"
              placeholder="https://home.example.com"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={ha.url}
              onChangeText={ha.setUrl}
              editable={!busy}
              className="h-11"
            />
            <Input
              accessibilityLabel="Long-lived access token"
              placeholder={connection ? 'New token (empty keeps the current one)' : 'Long-lived access token'}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              value={ha.token}
              onChangeText={ha.setToken}
              editable={!busy}
              className="h-11"
            />
            {connection && <Text className="px-1 text-xs text-muted-foreground">{HOME_ASSISTANT_HELP}</Text>}
            <View className="flex-row gap-2">
              <Button
                disabled={!ha.canConnect}
                onPress={() => void ha.connect()}
                className="h-11 self-start px-3.5"
              >
                <Text className="text-sm font-medium text-primary-foreground">{busy ? 'Connecting…' : connection ? 'Save' : 'Connect'}</Text>
              </Button>
              {editing && (
                <Button variant="ghost" disabled={busy} onPress={ha.cancelEdit} className="h-11 px-3.5">
                  <Text className="text-sm font-medium text-foreground">Cancel</Text>
                </Button>
              )}
            </View>
          </View>
        )}
        {owner && !status.canStore && !connection && (
          <Text className="text-xs text-muted-foreground">{"This server isn't set up to store tokens yet (HOUSEHOLD_KEYS_SECRET)."}</Text>
        )}
        {ha.error && <Text className="text-xs text-destructive">{ha.error}</Text>}

        {owner && connection && tools && tools.length > 0 && (
          <View className="gap-1.5">
            <Text className="px-1 text-xs text-muted-foreground">Tools the assistant may use</Text>
            <SettingsInset>
              {tools.map((t) => (
                <SettingsSwitchRow
                  key={t.name}
                  title={homeAssistantToolLabel(t.name)}
                  description={t.kind === 'read' ? 'Looks things up' : 'Changes things in your home'}
                  checked={homeAssistantToolAllowed(t.name, connection.allowedTools)}
                  onChange={(on) => ha.toggleTool(t.name, on)}
                />
              ))}
            </SettingsInset>
          </View>
        )}
      </View>
    </SettingsPanel>
  );
}

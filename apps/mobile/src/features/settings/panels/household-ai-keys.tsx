// HOUP-436: Settings > Integrations & keys > AI keys. The household's own
// AI keys: with one, receipts, recipes, listings, events and the assistant
// run on it with no monthly limit and nothing charged to the server. Members
// see which providers have a key (last four characters only); owners add and
// remove them. Web twin: apps/web/src/components/household-ai-keys.tsx.
import * as React from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { Sparkles } from '@homeup/ui/src/icons';
import { Button, FieldRow, FormSection, Input, Text } from '@homeup/ui';
import { AI_KEY_PROVIDER_META, aiKeysUsageLine, householdAiKeysDescription, useHouseholdAiKeys } from '@homeup/core';
import { api } from '@/lib/api-client';
import { SettingsPanel } from './settings-panel';

export function HouseholdAiKeys() {
  const keys = useHouseholdAiKeys(api);
  const { status, canAdd, busy, rowError } = keys;
  if (keys.hidden) return null;

  return (
    <SettingsPanel icon={Sparkles} title="Household AI keys" description={householdAiKeysDescription(status)}>
      {!keys.supported ? (
        <Text className="text-sm text-muted-foreground">Update your server to use your household&apos;s own AI key.</Text>
      ) : keys.failed ? (
        <Text className="text-sm text-muted-foreground">Couldn&apos;t load your AI keys. Check your connection and try again.</Text>
      ) : !status ? (
        <Text className="text-sm text-muted-foreground">Loading…</Text>
      ) : (
        <>
          <Text className="px-1 text-sm text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {aiKeysUsageLine(status)}
          </Text>
          <FormSection>
            {keys.providers.map((provider) => {
              const meta = AI_KEY_PROVIDER_META[provider];
              const saved = status.keys.find((k) => k.provider === provider);
              const draft = keys.drafts[provider]?.trim() ?? '';
              return (
                <FieldRow
                  key={provider}
                  label={meta.label}
                  hint={saved ? `Key ending ${saved.last4}` : 'No key'}
                  error={rowError?.provider === provider ? rowError.message : null}
                  action={
                    !status.isOwner ? undefined : saved ? (
                      <Button size="sm" variant="ghost" onPress={() => void keys.remove(provider)} disabled={busy === provider}>
                        Remove
                      </Button>
                    ) : !canAdd ? undefined : (
                      <Button size="sm" variant="ghost" onPress={() => void Linking.openURL(meta.keyUrl)}>
                        Get a key
                      </Button>
                    )
                  }
                >
                  {canAdd && status.canStore ? (
                    <View className="flex-row items-center gap-2">
                      <Input
                        className="flex-1"
                        value={keys.drafts[provider] ?? ''}
                        onChangeText={(v) => keys.setDraft(provider, v)}
                        placeholder={saved ? 'Replace key' : 'Paste key'}
                        autoCapitalize="none"
                        autoCorrect={false}
                        secureTextEntry
                        editable={busy !== provider}
                      />
                      <Button
                        size="sm"
                        variant={draft ? 'default' : 'outline'}
                        onPress={() => void keys.save(provider)}
                        disabled={busy === provider || !draft}
                      >
                        {busy === provider ? <ActivityIndicator size="small" /> : 'Save'}
                      </Button>
                    </View>
                  ) : null}
                </FieldRow>
              );
            })}
          </FormSection>
          {canAdd && !status.canStore && (
            <Text className="px-1 text-xs text-muted-foreground">This server isn&apos;t set up to store household keys yet.</Text>
          )}
          {!status.isOwner && <Text className="px-1 text-xs text-muted-foreground">A household owner can add or remove keys.</Text>}
        </>
      )}
    </SettingsPanel>
  );
}

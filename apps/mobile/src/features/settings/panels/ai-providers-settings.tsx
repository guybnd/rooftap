// Settings > Integrations & keys > AI providers (server operators only): the
// server's AI keys, custom providers (anything that speaks OpenAI's chat
// API), the model for each job, and which models households may pick. The
// rules live in core ai-providers.ts; this panel only edits the settings.
// Web twin: apps/web/src/components/ai-providers-settings.tsx.
import * as React from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import { Cpu, Plus, Trash2 } from '@homeup/ui/src/icons';
import { Button, Input, SearchablePicker, Switch, Text } from '@homeup/ui';
import {
  AI_FEATURES,
  aiModelPickerOptions,
  aiModelPriceLine,
  modelsForFeature,
  useAiProviders,
  withCustomProviderPhotos,
  withCustomProviderStream,
  withDefault,
  withOfferedAll,
  withOfferedToggled,
  withoutCustomProvider,
  withoutExtraModel,
} from '@homeup/core';
import { api } from '@/lib/api-client';
import { SettingsCheckbox, SettingsChoiceRow, SettingsInset, SettingsLabel, SettingsPanel } from './settings-panel';

function StatusWord({ isSet }: { isSet: boolean }) {
  return (
    <View className="shrink-0 flex-row items-center gap-1.5">
      {isSet && <View className="size-1.5 rounded-full bg-success" />}
      <Text className={isSet ? 'text-xs font-medium text-success' : 'text-xs font-medium text-muted-foreground'}>{isSet ? 'Key set' : 'No key'}</Text>
    </View>
  );
}

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className="size-9 items-center justify-center rounded-lg">
      <Trash2 size={16} className="text-muted-foreground" />
    </Pressable>
  );
}

export function AiProvidersSettings() {
  const ai = useAiProviders(api);
  const { status, ready, save, custom, extra } = ai;
  if (!status) return null;
  const { settings } = status;

  return (
    <SettingsPanel
      icon={Cpu}
      title="AI providers"
      description="The AI services this server uses, the model for each job, and the models households can choose. Keys work from the next request."
    >
      <View className="gap-2">
        <SettingsLabel>Providers</SettingsLabel>
        <SettingsInset>
          {status.providers.map((p) => {
            const key = ai.key(p.id);
            return (
            <View key={p.id} className="gap-2 px-3.5 py-3">
              <View className="flex-row items-center justify-between gap-2">
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-medium text-foreground">{p.label}</Text>
                  {p.builtIn && p.keyUrl ? (
                    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(p.keyUrl!)}>
                      <Text className="text-xs text-muted-foreground underline">Get a key</Text>
                    </Pressable>
                  ) : (
                    <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                      {p.baseURL}
                    </Text>
                  )}
                </View>
                <StatusWord isSet={p.isSet} />
                {!p.builtIn && <RemoveButton label={`Remove ${p.label}`} onPress={() => save((s) => withoutCustomProvider(s, p.id))} />}
              </View>
              <View className="flex-row items-center gap-2">
                <Input
                  className="h-11 flex-1"
                  value={key.draft}
                  onChangeText={key.type}
                  placeholder={p.builtIn ? 'Paste a new key' : 'Key, if the server needs one'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  editable={!key.busy}
                />
                <Button
                  size="sm"
                  variant={key.draft.trim() ? 'default' : 'outline'}
                  disabled={!key.canSave}
                  onPress={key.save}
                >
                  {key.busy ? <ActivityIndicator size="small" /> : 'Save'}
                </Button>
              </View>
              {!p.builtIn && (
                <>
                <View className="min-h-11 flex-row items-center justify-between gap-3">
                  <View className="min-w-0 flex-1">
                    <Text className="text-sm text-foreground">Stream replies</Text>
                    <Text className="text-xs text-muted-foreground">Show answers as they're written. Turn off if this server can't stream.</Text>
                  </View>
                  <Switch
                    label={`Stream replies from ${p.label}`}
                    checked={settings.custom.find((c) => c.id === p.id)?.stream !== false}
                    disabled={ai.saving}
                    onChange={(on) => save((s) => withCustomProviderStream(s, p.id, on))}
                  />
                </View>
                <View className="min-h-11 flex-row items-center justify-between gap-3">
                  <View className="min-w-0 flex-1">
                    <Text className="text-sm text-foreground">Reads photos</Text>
                    <Text className="text-xs text-muted-foreground">Lets people send photos in Assistant chats. Turn on only if its models can look at images.</Text>
                  </View>
                  <Switch
                    label={`${p.label} reads photos`}
                    checked={settings.custom.find((c) => c.id === p.id)?.photos === true}
                    disabled={ai.saving}
                    onChange={(on) => save((s) => withCustomProviderPhotos(s, p.id, on))}
                  />
                </View>
                </>
              )}
            </View>
            );
          })}
        </SettingsInset>

        {ai.adding ? (
          <SettingsInset className="gap-2 p-3.5">
            <Text className="text-sm font-medium text-foreground">Custom provider</Text>
            <Text className="text-xs text-muted-foreground">Any server that speaks OpenAI&apos;s chat API, such as Ollama, LM Studio or a company gateway.</Text>
            <Input className="h-11" placeholder="Name, e.g. Home Ollama" value={custom.label} onChangeText={(label) => ai.setCustom({ label })} />
            <Input
              className="h-11"
              placeholder="Address, e.g. http://ollama:11434/v1"
              autoCapitalize="none"
              autoCorrect={false}
              value={custom.baseURL}
              onChangeText={(baseURL) => ai.setCustom({ baseURL })}
            />
            <Input
              className="h-11"
              placeholder="Key (optional)"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              value={custom.key}
              onChangeText={(key) => ai.setCustom({ key })}
            />
            <Input
              className="h-11"
              placeholder="Models, e.g. qwen3:14b, llama3.1:8b"
              autoCapitalize="none"
              autoCorrect={false}
              value={custom.models}
              onChangeText={(models) => ai.setCustom({ models })}
            />
            <View className="flex-row justify-end gap-2 pt-1">
              <Button variant="ghost" size="sm" onPress={() => ai.setAdding(false)}>
                Cancel
              </Button>
              <Button size="sm" disabled={ai.addingCustom} onPress={() => void ai.addCustom()}>
                Add provider
              </Button>
            </View>
          </SettingsInset>
        ) : (
          <Button variant="ghost" size="sm" className="self-start" onPress={() => ai.setAdding(true)}>
            <View className="flex-row items-center gap-1.5">
              <Plus size={16} className="text-foreground" />
              <Text className="text-sm font-medium text-foreground">Add a custom provider</Text>
            </View>
          </Button>
        )}
      </View>

      <View className="gap-2">
        <SettingsLabel>Model for each job</SettingsLabel>
        <SettingsInset>
          {AI_FEATURES.map((f) => (
            <View key={f.id} className="gap-1.5 px-3.5 py-3">
              <Text className="text-sm font-medium text-foreground">{f.label}</Text>
              <Text className="text-xs text-muted-foreground">{f.hint}</Text>
              <SearchablePicker
                ariaLabel={f.label}
                options={aiModelPickerOptions(modelsForFeature(ready, f.id), 'Automatic: the first provider with a key')}
                value={settings.defaults[f.id] ?? ''}
                onChange={(ref) => save((s) => withDefault(s, f.id, ref))}
                searchPlaceholder="Search models"
              />
            </View>
          ))}
        </SettingsInset>
      </View>

      <View className="gap-2">
        <SettingsLabel>What households can choose</SettingsLabel>
        <SettingsInset role="radiogroup">
          <SettingsChoiceRow
            selected={settings.offered === null}
            onSelect={() => settings.offered !== null && save((s) => withOfferedAll(s, true, ready))}
            title="Every model this server has a key for"
            description={`${ready.length} ${ready.length === 1 ? 'model' : 'models'} right now, and new ones as you add keys.`}
          />
          <SettingsChoiceRow
            selected={settings.offered !== null}
            onSelect={() => settings.offered === null && save((s) => withOfferedAll(s, false, ready))}
            title="Only the models I tick"
            description="Pick them from the list below."
          />
        </SettingsInset>
        {settings.offered !== null && (
          <SettingsInset>
            {ready.length === 0 ? <Text className="px-3.5 py-3 text-xs text-muted-foreground">Add a key above to see its models.</Text> : null}
            {ready.map((m) => (
              <View key={m.ref} className="flex-row items-center">
                <View className="flex-1">
                  <SettingsCheckbox checked={settings.offered!.includes(m.ref)} onChange={() => save((s) => withOfferedToggled(s, m.ref))}>
                    <Text className="text-sm font-medium text-foreground">{m.label}</Text>
                    <Text className="text-xs text-muted-foreground">
                      {m.providerLabel} · {aiModelPriceLine(m)}
                    </Text>
                  </SettingsCheckbox>
                </View>
                {!m.verified && <RemoveButton label={`Remove ${m.label}`} onPress={() => save((s) => withoutExtraModel(s, m.ref))} />}
              </View>
            ))}
          </SettingsInset>
        )}
        <Text className="px-1 text-xs text-muted-foreground">
          A household with its own key for a provider can always pick that provider&apos;s verified models.
        </Text>
        <SettingsLabel className="pt-2">Add a model by name</SettingsLabel>
        <SearchablePicker
          ariaLabel="Provider for the new model"
          placeholder="Provider for a new model"
          options={status.providers.map((p) => ({ value: p.id, primary: p.label }))}
          value={extra.provider || null}
          onChange={(provider) => ai.setExtra({ provider })}
        />
        <View className="flex-row items-center gap-2">
          <Input
            className="h-11 flex-1"
            placeholder="Model id"
            autoCapitalize="none"
            autoCorrect={false}
            value={extra.id}
            onChangeText={(id) => ai.setExtra({ id: id.trim() })}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={!extra.provider || !extra.id}
            onPress={ai.addExtra}
          >
            Add model
          </Button>
        </View>
        <Text className="px-1 text-xs text-muted-foreground">
          Models you add aren&apos;t verified by Rooftap: tool calling may not work, and their spend counts at a cautious estimate unless priced in
          ASSISTANT_MODEL_PRICES.
        </Text>
      </View>
    </SettingsPanel>
  );
}

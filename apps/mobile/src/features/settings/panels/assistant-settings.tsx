// HOUP-443: Settings > Assistant, three of its tabs (manifest settingsTabs).
// General: what the assistant may do in each module (Read, Ask first, Act;
// deletes always ask) and which models it uses. Helpers: who sees each
// helper's chat and the household's notes for it. Memories: the facts it
// keeps about the household. Owners change the first two; anyone in the home
// can see and edit memories. Budgets and usage live in assistant-spending.tsx
// (HOUP-444).
// Web twin: apps/web/src/components/assistant-settings.tsx.
import { Pressable, View } from 'react-native';
import { Bell, Brain, Cpu, ShieldCheck, Sparkles, Trash2 } from '@homeup/ui/src/icons';
import { Button, Input, SearchablePicker, SegmentedControl, Text } from '@homeup/ui';
import {
  ASSISTANT_MODEL_FIELDS,
  DEFAULT_TRUST,
  HELPER_INSTRUCTIONS_MAX,
  HELPER_SHARE_OPTIONS,
  TRUST_OPTIONS,
  aiModelPickerOptions,
  assistantModules,
  helperCanShare,
  shownModelPick,
  useAssistantHelpers,
  useAssistantMemories,
  useAssistantSettings,
  useModules,
  useReplyNotifyPrefs,
  useTypedModels,
  type HelperShare,
  type ModuleId,
  type TrustLevel,
} from '@homeup/core';
import { assistantApi } from '@/features/assistant/assistant-api';
import { SettingsInset, SettingsPanel, SettingsSwitchRow } from './settings-panel';

/** General tab: what it may do, which models it uses, and your own reply pushes. */
export function AssistantSettings() {
  const modules = useModules();
  const { settings, isOwner, choices, save } = useAssistantSettings(assistantApi);
  const model = useTypedModels(settings, save);

  const reachable = assistantModules(modules.enabled);

  return (
    <View className="gap-4">
      <SettingsPanel
        icon={ShieldCheck}
        title="What it may do"
        description={
          isOwner
            ? 'Read only looks things up. Ask first proposes each change for a tap. Act makes changes straight away. Deleting always asks.'
            : "Set by the household's owners. Deleting always asks."
        }
      >
        {settings && reachable.length > 0 ? (
          <SettingsInset>
            {reachable.map((m) => (
              <View key={m.id} className="gap-2 px-3.5 py-3">
                <Text className="text-sm font-medium text-foreground">{m.label}</Text>
                {m.readOnly ? (
                  <Text className="text-sm text-muted-foreground">Looks up only</Text>
                ) : (
                  <SegmentedControl<TrustLevel>
                    accessibilityLabel={`${m.label} access`}
                    value={settings.trust[m.id as ModuleId] ?? DEFAULT_TRUST}
                    options={TRUST_OPTIONS}
                    onChange={(level) => {
                      if (isOwner) void save({ trust: { [m.id]: level } });
                    }}
                  />
                )}
              </View>
            ))}
          </SettingsInset>
        ) : (
          <Text className="text-sm text-muted-foreground">Switch on a tile like Tasks, Calendar, Groceries or Recipes to give the assistant something to reach.</Text>
        )}
      </SettingsPanel>

      <SettingsPanel
        icon={Cpu}
        title="Models"
        description={
          choices
            ? "Pick from the models this server offers, or any model on your household's own AI key. Quick asks suit a cheaper model."
            : "Leave blank to use the server's default. Quick asks use the cheaper model."
        }
      >
        {settings && (
          <View className="gap-3">
            {choices ? (
              ASSISTANT_MODEL_FIELDS.map(({ field, job, label, pickerLabel }) => {
                const shown = shownModelPick(settings[field], choices[job]);
                const fallback = choices.defaults[job];
                const options = aiModelPickerOptions(choices[job], fallback ? `Server default (${fallback.label})` : 'Server default');
                if (shown.extra) options.push(shown.extra);
                return (
                  <View key={job} className="gap-1">
                    <Text className="px-1 text-xs text-muted-foreground">{label}</Text>
                    <SearchablePicker
                      ariaLabel={pickerLabel}
                      options={options}
                      value={shown.value}
                      disabled={!isOwner}
                      searchPlaceholder="Search models"
                      onChange={(ref) => void save({ [field]: ref || null })}
                    />
                  </View>
                );
              })
            ) : (
              ASSISTANT_MODEL_FIELDS.map(({ field, label }) => {
                const typed = model(field);
                return (
                  <View key={field} className="gap-1">
                    <Text className="px-1 text-xs text-muted-foreground">{label}</Text>
                    <Input
                      value={typed.text}
                      editable={isOwner}
                      placeholder="Server default"
                      autoCapitalize="none"
                      onChangeText={typed.type}
                      onEndEditing={typed.leave}
                      className="h-11"
                    />
                  </View>
                );
              })
            )}
            <SettingsInset>
              <SettingsSwitchRow
                title="Show cost under each reply"
                checked={settings.showCostPerReply}
                disabled={!isOwner}
                onChange={(showCostPerReply) => void save({ showCostPerReply })}
              />
            </SettingsInset>
          </View>
        )}
      </SettingsPanel>

      {modules.server('assistant.reply-notifications') && <ReplyNotifications />}
    </View>
  );
}

/** Memories tab: facts the assistant keeps about the home. Anyone in the home can add or remove them. */
export function AssistantMemories() {
  const { memories, draft, setDraft, add, remove } = useAssistantMemories(assistantApi);

  return (
    <SettingsPanel icon={Brain} title="Memories" description="Facts the assistant keeps about your home. It adds its own as it learns; remove any you don't want.">
      {memories.length > 0 && (
        <SettingsInset>
          {memories.map((m) => (
            <View key={m.id} className="min-h-[48px] flex-row items-center gap-3 px-3.5 py-2">
              <View className="min-w-0 flex-1">
                <Text className="text-sm text-foreground">{m.text}</Text>
                {m.onlyYou && <Text className="text-xs text-muted-foreground">Only you</Text>}
              </View>
              {m.canRemove !== false && (
                <Pressable
                  onPress={() => void remove(m.id)}
                  accessibilityRole="button"
                  accessibilityLabel="Remove memory"
                  className="size-11 items-center justify-center rounded-lg"
                >
                  <Trash2 size={16} className="text-muted-foreground" />
                </Pressable>
              )}
            </View>
          ))}
        </SettingsInset>
      )}
      <View className="flex-row gap-2">
        <Input
          value={draft}
          maxLength={500}
          placeholder="e.g. Bins go out on Tuesday night"
          onChangeText={setDraft}
          onSubmitEditing={() => void add()}
          className="h-11 flex-1"
        />
        <Button onPress={() => void add()} disabled={!draft.trim()} className="h-11 px-3.5">
          <Text className="text-sm font-medium text-primary-foreground">Add</Text>
        </Button>
      </View>
    </SettingsPanel>
  );
}

/**
 * Helpers tab (core module-helpers.ts): who sees each helper's chat, and the
 * household's own notes for it. Owners set both; notes only add to the
 * helper's rules, never replace them. A helper that can't be shared (Gifts)
 * always stays just you.
 */
export function AssistantHelpers() {
  const { helpers, isOwner, helper } = useAssistantHelpers(assistantApi);
  if (!helpers) return null;
  return (
    <SettingsPanel
      icon={Sparkles}
      title="Helpers"
      description={
        isOwner
          ? 'Household gives everyone one chat with a helper, so anyone can chime in. Notes add to how a helper works and never change its privacy rules.'
          : "Set by the household's owners."
      }
    >
      {helpers.length === 0 ? (
        <Text className="text-sm text-muted-foreground">Switch on a tile like Groceries, Costs or Recipes to get its helper.</Text>
      ) : (
        <View className="gap-3">
          {helpers.map((h) => {
            const own = helper(h.id);
            const canShare = helperCanShare(h);
            return (
              <SettingsInset key={h.id}>
                <View className="gap-2.5 px-3.5 py-3">
                  <View>
                    <Text className="text-sm font-medium text-foreground">{h.label}</Text>
                    <Text className="text-xs text-muted-foreground">{canShare ? 'Who sees this chat' : 'Always just you'}</Text>
                  </View>
                  {canShare && (
                    <SegmentedControl<HelperShare>
                      accessibilityLabel={`Who sees the ${h.label} chat`}
                      value={own.share}
                      options={HELPER_SHARE_OPTIONS}
                      onChange={own.setShare}
                    />
                  )}
                  <View className="gap-1">
                    <Input
                      value={own.notes}
                      editable={isOwner}
                      maxLength={HELPER_INSTRUCTIONS_MAX}
                      multiline
                      textAlignVertical="top"
                      accessibilityLabel={`Notes for the ${h.label}`}
                      placeholder={isOwner ? 'Notes, e.g. We shop at Aldi on Saturdays. No pork.' : 'No notes'}
                      onChangeText={own.typeNotes}
                      onEndEditing={own.saveNotes}
                      className="h-auto min-h-[72px] py-2"
                    />
                    {isOwner && own.notes.length > HELPER_INSTRUCTIONS_MAX - 80 ? (
                      <Text className="px-1 text-[11px] tabular-nums text-muted-foreground">{HELPER_INSTRUCTIONS_MAX - own.notes.length} left</Text>
                    ) : null}
                  </View>
                </View>
              </SettingsInset>
            );
          })}
        </View>
      )}
    </SettingsPanel>
  );
}

/** Your own say over pushes for replies that land after you left (not the household's). */
function ReplyNotifications() {
  return (
    <SettingsPanel icon={Bell} title="When it answers after you leave" description="Just for you. Only sent if you weren't looking at the chat.">
      <ReplyNotificationRows />
    </SettingsPanel>
  );
}

/**
 * The two assistant_notify_prefs switches. Also shown in Settings > Notifications,
 * so every switch for a push lives in one place too.
 */
export function ReplyNotificationRows({ description }: { description?: string }) {
  const { prefs, save } = useReplyNotifyPrefs(assistantApi);
  if (!prefs) return null;
  return (
    <SettingsInset>
      <SettingsSwitchRow title="Send a notification" description={description} checked={prefs.replies} onChange={(replies) => save({ replies })} />
      <SettingsSwitchRow
        title="Include the answer"
        description={'Off shows only "Rooftap answered".'}
        checked={prefs.preview}
        disabled={!prefs.replies}
        onChange={(preview) => save({ preview })}
      />
    </SettingsInset>
  );
}

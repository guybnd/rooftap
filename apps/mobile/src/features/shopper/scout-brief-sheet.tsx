// HOUP-435: the Scout brief (Hearth M4, a sheet with live controls). What
// they're after in their own words, a budget, when it's needed by and where
// they'll buy; "Find options" is the one primary (H2). A household without AI
// on its plan sees why and where to add its own key, never a dead button.
// Web twin: apps/web/src/app/shopper/scout-brief-sheet.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Sparkles } from '@homeup/ui/src/icons';
import { ItemFormSheet, FormSection, FieldRow, Input, SegmentedControl, Text, cn } from '@homeup/ui';
import {
  SCOUT_BRIEF_MAX,
  SCOUT_NEED_BY_OPTIONS,
  SCOUT_WHERE_LABELS,
  type ScoutPrefill,
  SCOUT_WHERE_OPTIONS,
  useScoutForm,
} from '@homeup/core';
import { KeepFromField } from './keep-from-field';
import { startScout } from './shopper-api';

const SCOUT_SECTION = { id: 'shopper', Icon: Sparkles };

export function ScoutBriefSheet({
  open,
  onOpenChange,
  currency,
  prefill,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currency: string;
  /** A brief handed over from another section (a Home Setup item). */
  prefill?: ScoutPrefill | null;
}) {
  const router = useRouter();
  const { form, set, symbol, toggleWhere, saving, error, canSubmit, submit } = useScoutForm({
    open,
    currency,
    prefill,
    startScout,
    onStarted: (id) => {
      onOpenChange(false);
      router.push(`/shopper/scout/${id}` as Href);
    },
  });

  return (
    <ItemFormSheet
      open={open}
      onOpenChange={onOpenChange}
      section={SCOUT_SECTION}
      title="Scout"
      onSubmit={submit}
      submitLabel="Find options"
      saving={saving}
      canSubmit={canSubmit}
    >
      <FormSection>
        <FieldRow label="What are you after" hint="Say what matters: size, room, must-haves, what you'll use it for.">
          <Input
            autoFocus
            value={form.text}
            onChangeText={(text) => set({ text })}
            maxLength={SCOUT_BRIEF_MAX}
            multiline
            numberOfLines={3}
            placeholder="A 65 inch TV for a bright lounge, mostly films and footy"
          />
        </FieldRow>
        <View className="flex-row gap-2">
          <FieldRow label="Budget from" className="flex-1">
            <Input keyboardType="decimal-pad" value={form.from} onChangeText={(from) => set({ from })} placeholder={`${symbol}1,500`} />
          </FieldRow>
          <FieldRow label="Up to" className="flex-1">
            <Input keyboardType="decimal-pad" value={form.upTo} onChangeText={(upTo) => set({ upTo })} placeholder={`${symbol}2,000`} />
          </FieldRow>
        </View>
        <FieldRow label="Need it by">
          <SegmentedControl
            accessibilityLabel="Need it by"
            value={form.needBy}
            onChange={(needBy) => set({ needBy })}
            options={SCOUT_NEED_BY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
        </FieldRow>
        <FieldRow label="Where">
          <View className="flex-row flex-wrap gap-2" accessibilityRole="none">
            {SCOUT_WHERE_OPTIONS.map((w) => {
              const on = form.where.includes(w);
              return (
                <Pressable
                  key={w}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() => toggleWhere(w)}
                  className={cn('h-9 justify-center rounded-full border px-3.5', on ? 'border-transparent bg-foreground' : 'border-border')}
                >
                  <Text className={cn('text-sm font-medium', on ? 'text-background' : 'text-muted-foreground')}>{SCOUT_WHERE_LABELS[w]}</Text>
                </Pressable>
              );
            })}
          </View>
        </FieldRow>
        {error ? (
          <Text className="text-sm text-destructive">
            {error.message}
            {error.needsKey && (
              <Text
                className="font-medium text-primary"
                accessibilityRole="link"
                onPress={() => {
                  onOpenChange(false);
                  router.push('/settings/integrations' as Href);
                }}
              >
                {' '}Open AI keys
              </Text>
            )}
          </Text>
        ) : (
          <Text className="text-xs text-muted-foreground">Uses your household&apos;s AI key or Plus. Takes about a minute.</Text>
        )}
      </FormSection>
      <KeepFromField value={form.hiddenFrom} onChange={(hiddenFrom) => set({ hiddenFrom })} />
    </ItemFormSheet>
  );
}

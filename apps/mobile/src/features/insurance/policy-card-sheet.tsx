// Insurance: a policy as an item card (Guy, 2026-12-04: "pressing one can
// show the card from C, swipe between them with more relevant ones up
// front"). Its price, stat lines and quotes as bars, with Check prices and
// Edit. A sideways swipe or the arrows move to the next policy; the order
// comes from core policiesByRelevance, so what needs a look comes first.
// Web twin: apps/web/src/app/insurance/policy-card-sheet.tsx.
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { ChevronLeft, ChevronRight, Pencil, Phone } from 'lucide-react-native';
import { BottomSheet, BottomSheetScrollView, Button, LeadingTile, PropertyGroup, Text, haptics, MeterTrack } from '@homeup/ui';
import { countryName, formatMoneyIn, policyCard, useModules, type InsurancePolicy } from '@homeup/core';
import { FilesRow } from '@/components/documents/files-row';
import { ContactRow } from '@/components/contacts/contact-row';
import { KIND_ICON } from './kind-icon';

export function PolicyCardSheet({
  open,
  onOpenChange,
  policies,
  index,
  onIndexChange,
  home,
  region,
  nameOf,
  onEdit,
  onCheckPrices,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Held policies, most relevant first. */
  policies: InsurancePolicy[];
  index: number;
  onIndexChange: (index: number) => void;
  home: string;
  region?: string | null;
  nameOf: (userId: string) => string;
  onEdit: (p: InsurancePolicy) => void;
  onCheckPrices: (p: InsurancePolicy) => void;
}) {
  const policy = policies[index];
  const contactsOn = useModules().feature('contacts.insurance');
  const count = policies.length;
  const go = React.useCallback(
    (step: number) => {
      if (count < 2) return;
      haptics.select();
      onIndexChange((index + step + count) % count);
    },
    [count, index, onIndexChange],
  );
  // Sideways only: a vertical drag still scrolls or closes the sheet.
  const swipe = React.useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetX([-24, 24])
        .failOffsetY([-16, 16])
        .onEnd((e) => {
          if (Math.abs(e.translationX) > 60) go(e.translationX < 0 ? 1 : -1);
        }),
    [go],
  );

  if (!policy) return null;
  const card = policyCard(policy, home, nameOf);
  const Icon = KIND_ICON[policy.kind];
  const abroad = policy.country && policy.country !== (region ?? '').toUpperCase() ? countryName(policy.country) : null;
  const sub = [policy.provider, abroad].filter(Boolean).join(' · ');

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} className="pb-4">
      <GestureDetector gesture={swipe}>
        <BottomSheetScrollView contentContainerClassName="gap-4 px-4 pb-6">
          <View className="flex-row items-center gap-3">
            <LeadingTile sectionId="insurance" Icon={Icon} size="md" />
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="font-heading text-lg font-semibold text-foreground">
                {policy.title}
              </Text>
              {!!sub && (
                <Text numberOfLines={1} className="text-sm text-muted-foreground">
                  {sub}
                </Text>
              )}
            </View>
            {policy.status === 'to_check' && (
              <View className="rounded-full bg-warning/15 px-2">
                <Text className="text-xs font-medium text-warning">To check</Text>
              </View>
            )}
            {policy.status === 'cancelling' && (
              <View className="rounded-full bg-muted px-2">
                <Text className="text-xs font-medium text-muted-foreground">Cancelling</Text>
              </View>
            )}
          </View>

          {card.price && (
            <View>
              <Text className="font-heading text-hero-section leading-none text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                {card.price}
              </Text>
              {card.priceCaption && <Text className="mt-1 text-sm text-muted-foreground">{card.priceCaption}</Text>}
            </View>
          )}

          {card.lines.length > 0 && (
            <View className="border-y border-border">
              {card.lines.map((l, i) => (
                <View key={l.label} className={`flex-row items-baseline justify-between gap-3 py-2 ${i > 0 ? 'border-t border-border' : ''}`}>
                  <Text className="text-sm text-muted-foreground">{l.label}</Text>
                  {l.label === 'Claims' ? (
                    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`tel:${l.value.replace(/\s/g, '')}`)} className="min-w-0 flex-row items-center gap-1">
                      <Phone size={14} className="text-foreground" />
                      <Text className="text-sm font-medium text-foreground underline">{l.value}</Text>
                    </Pressable>
                  ) : (
                    <Text
                      className={`min-w-0 shrink text-right text-sm font-medium ${l.tone === 'up' ? 'text-warning' : l.tone === 'down' ? 'text-success' : 'text-foreground'}`}
                      style={{ fontVariant: ['tabular-nums'] }}
                    >
                      {l.value}
                    </Text>
                  )}
                </View>
              ))}
            </View>
          )}

          {card.quotes.length > 0 && (
            <View accessibilityLabel="Quotes" className="gap-1.5">
              <Text className="text-xs text-muted-foreground">Quotes, a year</Text>
              {card.quotes.map((q, i) => (
                <View key={`${q.provider}-${i}`} className="flex-row items-center gap-2">
                  <Text numberOfLines={1} className="w-28 text-xs text-foreground">
                    {q.current ? `${q.provider} (now)` : q.provider}
                  </Text>
                  <MeterTrack className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <View
                      className={`h-full rounded-full ${q.best ? 'bg-success' : q.current ? 'bg-foreground' : 'bg-foreground/40'}`}
                      style={{ width: `${card.peakCents ? (q.yearlyCents / card.peakCents) * 100 : 0}%` }}
                    />
                  </MeterTrack>
                  <Text className={`w-20 text-right text-xs font-semibold ${q.best ? 'text-success' : 'text-foreground'}`} style={{ fontVariant: ['tabular-nums'] }}>
                    {formatMoneyIn(q.yearlyCents, card.currency)}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* Contact then Files, in one group as in the mock (pick 5 A); Files alone while Contacts is off. */}
          {contactsOn ? (
            <PropertyGroup key={policy.id}>
              <ContactRow groupId={policy.group_id} entityType="insurance_policy" entityId={policy.id} privateItem={policy.private} onNavigate={() => onOpenChange(false)} />
              <FilesRow groupId={policy.group_id} entityType="insurance_policy" entityId={policy.id} privateItem={policy.private} />
            </PropertyGroup>
          ) : (
            <FilesRow key={policy.id} standalone groupId={policy.group_id} entityType="insurance_policy" entityId={policy.id} privateItem={policy.private} />
          )}

          <View className="flex-row gap-2">
            <Button className="h-10 flex-1 rounded-full" onPress={() => onCheckPrices(policy)}>
              <Text className="text-sm font-medium text-primary-foreground">Check prices</Text>
            </Button>
            <Button variant="secondary" className="h-10 flex-1 flex-row gap-1.5 rounded-full" onPress={() => onEdit(policy)}>
              <Pencil size={16} className="text-secondary-foreground" />
              <Text className="text-sm font-medium text-secondary-foreground">Edit</Text>
            </Button>
          </View>

          {count > 1 && (
            <View className="flex-row items-center justify-between">
              <Pressable accessibilityRole="button" accessibilityLabel="Previous policy" onPress={() => go(-1)} className="size-10 items-center justify-center rounded-full">
                <ChevronLeft size={20} className="text-foreground" />
              </Pressable>
              <Text className="text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                {index + 1} of {count}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Next policy" onPress={() => go(1)} className="size-10 items-center justify-center rounded-full">
                <ChevronRight size={20} className="text-foreground" />
              </Pressable>
            </View>
          )}
        </BottomSheetScrollView>
      </GestureDetector>
    </BottomSheet>
  );
}

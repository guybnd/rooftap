// The launch "What's new" (whats-new/README.md, Guy's pick Oct 21: the sheet,
// plus a full-screen card for big launches). On Home, once modules have
// loaded and nothing else is up, everything this device hasn't seen shows in
// one go: spotlight cards first, one per page, then a pull-up sheet with the
// rest. Closing either marks the whole batch seen.
import * as React from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight } from '@homeup/ui/src/icons';
import {
  BottomSheet,
  BottomSheetScrollView,
  Button,
  LeadingTile,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  SectionGlow,
  SectionProvider,
  Text,
} from '@homeup/ui';
import { whatsNewHeadline, type WhatsNewSpotlight, useWhatsNewLaunch } from '@homeup/core';
import { isHomePath, useRouteSelect } from '@/lib/route-now';
import { useDataCache } from '@/lib/data-cache';
import { WhatsNewGroups, tileFor } from './whats-new-list';

const HISTORY_HREF = '/settings/about';

function Spotlight({ entry, index, count, onNext, onSkip, onTry }: WhatsNewSpotlight) {
  const insets = useSafeAreaInsets();
  const { sectionId, Icon, label } = tileFor(entry);
  const last = index === count - 1;
  return (
    <SectionProvider sectionId={sectionId}>
      <View className="flex-1 bg-background">
        <SectionGlow sectionId={sectionId} />
        <View className="flex-1 gap-5 px-5" style={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24 }}>
          <View className="flex-row items-center justify-between">
            <Text className="text-micro-label uppercase text-muted-foreground">
              What&apos;s new{count > 1 ? ` · ${index + 1} of ${count}` : ''}
            </Text>
            <Pressable onPress={onSkip} accessibilityRole="button" hitSlop={12}>
              <Text className="text-body font-semibold text-muted-foreground">Skip</Text>
            </Pressable>
          </View>

          {/* Hearth §13.13: on the ground under the module's glow, no card; the
              way in is a "Show me" row, not a second button. */}
          <View className="flex-1 justify-center gap-3.5 px-1">
            <LeadingTile sectionId={sectionId} Icon={Icon} size="xl" />
            {label && <Text className="text-micro-label uppercase text-muted-foreground">New in {label}</Text>}
            <Text accessibilityRole="header" className="text-display text-foreground">
              {entry.title}
            </Text>
            <Text className="text-body leading-relaxed text-foreground/85">{entry.body}</Text>
            {onTry && (
              <ListGroup className="mt-3">
                <ListItem className="items-center gap-3" onPress={onTry} accessibilityRole="button">
                  <LeadingTile sectionId={sectionId} Icon={Icon} size="md" />
                  <ListItemContent>
                    <ListItemTitle>Show me</ListItemTitle>
                    {label && (
                      <ListItemMeta>
                        <Text className="text-caption text-muted-foreground">Opens {label}</Text>
                      </ListItemMeta>
                    )}
                  </ListItemContent>
                  <ListItemTrailing className="mt-0">
                    <ChevronRight size={16} className="text-muted-foreground" />
                  </ListItemTrailing>
                </ListItem>
              </ListGroup>
            )}
          </View>

          {count > 1 && (
            <View className="flex-row items-center justify-center gap-1.5" importantForAccessibility="no-hide-descendants">
              {Array.from({ length: count }, (_, i) => (
                <View key={i} className={i === index ? 'h-1.5 w-[18px] rounded-full bg-primary' : 'size-1.5 rounded-full bg-border'} />
              ))}
            </View>
          )}

          <View className="flex-row gap-2.5">
            <Button size="lg" className="h-[50px] flex-1 rounded-2xl" onPress={onNext}>
              {last ? 'Done' : 'Next'}
            </Button>
          </View>
        </View>
      </View>
    </SectionProvider>
  );
}

export function WhatsNewSheet() {
  const router = useRouter();
  const { group, userSettings, isGroupOwner, pendingInvitations } = useDataCache();
  // Renders again only when Home comes or goes, not on every page change (lib/route-now.ts).
  const onHome = useRouteSelect(isHomePath);
  const { open, view, dismiss, spotlight, leave } = useWhatsNewLaunch({
    platform: 'mobile',
    hidden: userSettings?.hidden_sections,
    onHome: onHome && !!group,
    isOwner: isGroupOwner,
    pendingInvitations: pendingInvitations.length,
    go: (href) => router.push(href as never),
  });

  if (!open || !view) return null;
  if (spotlight) {
    return (
      <Modal visible onRequestClose={dismiss} animationType="fade" statusBarTranslucent navigationBarTranslucent>
        <Spotlight {...spotlight} />
      </Modal>
    );
  }

  return (
    <BottomSheet open onOpenChange={(o) => !o && dismiss()} className="pb-4">
      <View className="gap-1 px-5 pb-4">
        <Text className="text-micro-label uppercase text-muted-foreground">What&apos;s new</Text>
        <Text accessibilityRole="header" className="text-display text-foreground">
          {whatsNewHeadline(view)}
        </Text>
      </View>
      <BottomSheetScrollView>
        <View className="gap-4 px-4">
          <WhatsNewGroups view={view} onOpen={leave} onMore={() => leave(HISTORY_HREF)} />
          <Button size="lg" className="h-[50px] rounded-2xl" onPress={dismiss}>
            Got it
          </Button>
          <Text className="text-center text-caption text-muted-foreground">Every update is in Settings › About &amp; updates</Text>
        </View>
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

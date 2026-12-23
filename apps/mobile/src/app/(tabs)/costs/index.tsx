// Costs (native). Since the Oct 22 redesign the screen is one page for a
// month (features/costs/costs-overview.tsx): spent out of the goal and what
// the month should end at, income, a chart of the months that picks the
// month for the whole page, and the categories opening into their shops,
// recurring costs and costs added by hand. What it holds and does is
// core useCostsPage, shared with the web. Every figure comes from core
// costMonth, so Home, the digest and the assistant agree with it. With Up
// connected, "All payments" in the ⋯ menu shows every payment as a list
// (money-view.tsx). Web twin: apps/web/src/app/costs/page.tsx.
import * as React from 'react';
import { Pressable, View, type ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { ChevronLeft, X } from '@homeup/ui/src/icons';
import { Text, Button, Card, LeadingTile, ScreenBackground, GroupLabel, SkeletonPage } from '@homeup/ui';
import { type CostsPage, CostCategoriesProvider, UpOverviewProvider, useCostsPage, useModules, useUpConnected, useUpOverview } from '@homeup/core';
import { CommentLink } from '@/components/comment-link';
import { FocusScroll, useFocusId } from '@/components/focus-flash';
import { NoGroupScreen } from '@/components/no-group-screen';
import { CostModal } from '@/features/costs/cost-modal';
import { CostsOverview } from '@/features/costs/costs-overview';
import { MoneyView } from '@/features/costs/money-view';
import { upBankApi } from '@/features/costs/up-bank-api';
import { useModuleSettingsSheet } from '@/features/settings/module-settings-sheet';
import { useDataCache } from '@/lib/data-cache';
import { sectionIconFor } from '@/lib/section-icons';

// The bank overview wraps the whole screen so every figure can read the payments.
export default function CostsSectionScreen() {
  const modules = useModules();
  return (
    <UpOverviewProvider api={upBankApi} enabled={modules.server('connectors.up-bank')} linking={modules.server('connectors.up-bank-links')}
      sharing={modules.server('connectors.up-bank-sharing')}
    >
      <CostsScreenBody />
    </UpOverviewProvider>
  );
}

function CostsScreenBody() {
  const upConnected = useUpConnected();
  const { linking } = useUpOverview();
  const insets = useSafeAreaInsets();
  // A link to one cost line (?focus=<id>, the Assistant's rows): open its category, scroll to it and flash it.
  const focusId = useFocusId();
  const scrollRef = React.useRef<ScrollView>(null);
  const { group, currentUserId, userSettings, memberProfiles, loading } = useDataCache();
  const settings = useModuleSettingsSheet('costs');
  const page = useCostsPage({ group, currentUserId, memberProfiles, userSettings, loading });

  if (!page.ready) return <SkeletonPage />;
  if (!group) return <NoGroupScreen />;
  const { items, nameOf, payments, sheet } = page;

  return (
    <CostCategoriesProvider items={items}>
      <ScreenBackground>
        <CommentLink kind="cost" items={items} />
        <FocusScroll scrollRef={scrollRef}>
        {payments.open ? (
          <KeyboardAwareScrollView
            ref={scrollRef as never}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 96, gap: 16 }}
          >
            <Pressable accessibilityRole="button" onPress={payments.hide} className="min-h-10 flex-row items-center gap-1 self-start">
              <ChevronLeft size={16} className="text-foreground" />
              <Text className="text-sm font-medium text-foreground">Costs</Text>
            </Pressable>
            <MoneyView items={items} currentUserId={currentUserId ?? null} nameOf={nameOf} onOpenItem={page.openItem} onSetAmount={page.setAmount} />
          </KeyboardAwareScrollView>
        ) : (
          <CostsOverview
            page={page}
            scrollRef={scrollRef}
            focusId={focusId}
            onOpenSettings={settings.available ? settings : null}
            onOpenPayments={upConnected && linking ? payments.show : null}
            footer={page.suggestions.length > 0 ? <Suggestions page={page} /> : null}
          />
        )}
        </FocusScroll>

        {settings.sheet}

        <CostModal
          key={sheet.key}
          open={sheet.open}
          item={sheet.item}
          groupId={group.id}
          currentUserId={currentUserId}
          defaultCategory={sheet.category}
          onArchive={sheet.archive}
          onClose={sheet.close}
          onSave={sheet.save}
        />
      </ScreenBackground>
    </CostCategoriesProvider>
  );
}

/** From your other sections: the chosen home's rent and what Home setup adds up to. */
function Suggestions({ page }: { page: CostsPage }) {
  return (
    <Card size="sm" className="rounded-3xl">
      <View className="flex-row items-center justify-between gap-2 px-4">
        <GroupLabel>From your other sections</GroupLabel>
        <Pressable onPress={page.dismissSuggestions} hitSlop={12} accessibilityRole="button" accessibilityLabel="Dismiss">
          <X size={16} className="text-muted-foreground" />
        </Pressable>
      </View>
      {page.suggestions.map((s) => (
        <View key={s.id} className="flex-row items-center gap-3 px-4">
          <LeadingTile sectionId={s.sectionId} Icon={sectionIconFor(s.sectionId)} size="sm" />
          <View className="min-w-0 flex-1">
            <Text className="text-sm font-medium text-foreground" numberOfLines={1}>{s.label}</Text>
            <Text className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
              {s.detail}
            </Text>
          </View>
          <Button size="sm" variant="outline" onPress={s.add}>
            {s.addLabel}
          </Button>
        </View>
      ))}
    </Card>
  );
}

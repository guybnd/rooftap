// HOUP-79: native Checklists — live data via HOUP-86's native StoreEnvironment +
// useDataCache() provider. Reuses @homeup/core's checklists domain logic and all
// four Legend stores verbatim (HOUP-73) — no new core code beyond the
// useChecklistToggle/currency-helper promotions this ticket adds (see the
// approved plan). Faithful-but-focused port of
// apps/web/src/app/checklists/page.tsx: active/completed groups, type + date
// pills, a local completion meter, and "Start again" on completed runs.
//
// HOUP-208: ScrollView (via SectionScreen) -> FlashList. Active/completed
// groups flatten into one array via @homeup/ui's flattenGroups/SectionRow
// (the HOUP-205/206 pattern); this screen no longer uses the shared
// SectionScreen shell (its ScrollView doesn't compose with a screen-owned
// FlashList) — the lede/New button hoist into ListHeaderComponent instead,
// with ScreenBackground + safe-area padding applied directly, matching
// tasks/groceries/costs/appointments.
import * as React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type ListRenderItem } from '@shopify/flash-list';
import { useRouter, type Href } from 'expo-router';
import { ListChecks } from '@homeup/ui/src/icons';
import {
  AddButton,
  Text,
  EmptyState,
  ScreenBackground,
  ListSlice,
  flattenGroups,
  rowSpacingClassName,
  useListCards,
  type SectionRow,
  SkeletonPage,
  PageHead,
} from '@homeup/ui';
import { useChecklistsPage, type Checklist } from '@homeup/core';
import { PageList, PageListTop } from '@/components/page-scroll';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { ChecklistRow } from '@/features/checklists/checklist-row';
import { FirstSteps } from '@/components/first-steps';

export default function ChecklistsSectionScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { group, currentUserId, loading: cacheLoading } = useDataCache();
  const openList = React.useCallback((id: string) => router.push(`/checklists/${id}` as Href), [router]);
  const page = useChecklistsPage({ groupId: group?.id, currentUserId, openList });
  const { active, completed, itemsOf, startAgain } = page;

  // HOUP-208: flatten active/completed groups into one FlashList data array
  // (the HOUP-205/206 pattern).
  const flatData = React.useMemo<SectionRow<Checklist>[]>(
    () =>
      flattenGroups<Checklist>(
        [
          { rows: active },
          { header: completed.length > 0 ? { label: 'Completed', tone: 'muted' as const } : undefined, rows: completed },
        ],
        (l) => l.id
      ),
    [active, completed]
  );
  // Each row's card, so a card moves as one in the page's arrive (HOUP-783).
  const cards = useListCards(flatData);

  // Stable between renders that change no row: FlashList then skips the rows.
  const renderItem = React.useCallback<ListRenderItem<SectionRow<Checklist>>>(({ item: row, index }) => {
    const prev = index > 0 ? flatData[index - 1] : undefined;
    const spacing = rowSpacingClassName(prev, row);
    if (row.kind === 'group-header') {
      return (
        <ListSlice card={cards.get(row.id) ?? row.id} className={spacing}>
          <Text className="cap-inscription px-1 text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground">{row.label}</Text>
        </ListSlice>
      );
    }
    const list = row.item;
    return (
      <ListSlice card={cards.get(row.id) ?? row.id} pos={row.pos} className={spacing}>
        <ChecklistRow
          list={list}
          items={itemsOf(list.id)}
          onPress={() => openList(list.id)}
          onStartAgain={list.completed_at ? () => startAgain(list) : undefined}
        />
      </ListSlice>
    );
  }, [flatData, cards, itemsOf, openList, startAgain]);

  if (cacheLoading || !page.ready) {
    return (
      <SkeletonPage />
    );
  }

  if (!group) {
    return <NoGroupScreen />;
  }

  const head = (
    <PageHead
      title="Checklists"
      actions={<AddButton onPress={() => router.push('/checklists/new' as Href)} accessibilityLabel="New checklist" />}
      {...page.hero}
    />
  );

  const listHeader = (
    <PageListTop>
      {page.empty && (
        <EmptyState
          icon={ListChecks}
          title="No checklists yet"
          description="Lists you work through together: packing, hosting, moving in."
        >
          <FirstSteps moduleId="checklists" add={{ label: 'New checklist', onPress: () => router.push('/checklists/new' as Href) }} />
        </EmptyState>
      )}
    </PageListTop>
  );

  return (
    <ScreenBackground>
      <PageList
        head={head}
        data={flatData}
        keyExtractor={(row) => row.id}
        getItemType={(row) => row.kind}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        contentContainerStyle={{
          paddingBottom: insets.bottom + 96,
        }}
      />
    </ScreenBackground>
  );
}

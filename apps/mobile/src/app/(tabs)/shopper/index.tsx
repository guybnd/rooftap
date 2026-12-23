// HOUP-434: Shopper, the household's list of things to buy. The Hero counts
// what is at a good price now (H1); the segmented control sits on the list it
// filters (H5); each row carries its deal word and trend. Prices come from
// the server's sources into the synced offer and snapshot stores.
// Web twin: apps/web/src/app/shopper/page.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { type ListRenderItem } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Archive, Plus, ShoppingBag, Sparkles } from '@homeup/ui/src/icons';
import {
  Text,
  Button,
  EmptyState,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  ScreenBackground,
  SegmentedControl,
  ListSlice,
  flattenGroups,
  useListCards,
  type SectionRow,
  GroupLabel,
  SkeletonPage,
  PageHead,
  OfflineNote,
} from '@homeup/ui';
import { readScoutPrefill, SHOPPER_TABS, useShopperPage, type ShopperRowSummary } from '@homeup/core';
import { PageList, PageListTop } from '@/components/page-scroll';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { WantRow } from '@/features/shopper/want-row';
import { WantFormSheet } from '@/features/shopper/want-form-sheet';
import { ScoutBriefSheet } from '@/features/shopper/scout-brief-sheet';
import { ScoutRunRow } from '@/features/shopper/scout-run-row';
import { shopperApi } from '@/features/shopper/shopper-api';
import { ModuleSettingsButton } from '@/features/settings/module-settings-sheet';
import { FirstSteps } from '@/components/first-steps';

export default function ShopperScreen() {
  const router = useRouter();
  const { group, currentUserId, isOnline, loading: cacheLoading } = useDataCache();
  const page = useShopperPage({ groupId: group?.id, currentUserId, isOnline, api: shopperApi });
  const { rows, tab, currency, scout, addSheet } = page;

  // A Home Setup item's "Find with Scout" lands here with ?scout=…&upto=…:
  // hand the brief over and clear the params (this tab stays mounted, so the
  // next hand-off is a fresh change).
  const params = useLocalSearchParams<{ scout?: string; upto?: string }>();
  const openScoutWith = scout.openWith;
  React.useEffect(() => {
    const found = readScoutPrefill({ scout: params.scout, upto: params.upto });
    if (!found) return;
    openScoutWith(found);
    router.setParams({ scout: undefined, upto: undefined });
  }, [params.scout, params.upto, router, openScoutWith]);

  const flatData = React.useMemo<SectionRow<ShopperRowSummary>[]>(
    () => flattenGroups<ShopperRowSummary>([{ rows }], (r) => r.want.id),
    [rows],
  );
  // Each row's card, so the list moves as one card in the page's arrive (HOUP-783).
  const cards = useListCards(flatData);

  const openAdd = () => addSheet.show(true);

  if (cacheLoading || !page.ready) return <SkeletonPage />;
  if (!group) return <NoGroupScreen />;

  const head = (
    <PageHead
      title="Shopper"
      actions={
        <>
          <ModuleSettingsButton moduleId="shopper" className="h-9 w-9" />
          {scout.on && (
            <Button size="sm" variant="secondary" onPress={scout.open} disabled={!isOnline}>
              <Sparkles size={14} className="text-foreground" />
              <Text className="text-sm font-medium text-foreground">Scout</Text>
            </Button>
          )}
          <Button size="sm" onPress={openAdd}>
            <Plus size={14} className="text-primary-foreground" />
            <Text className="text-sm font-medium text-primary-foreground">Add</Text>
          </Button>
        </>
      }
      {...page.hero}
    />
  );

  const listHeader = (
    <PageListTop>
      <OfflineNote about="prices" />

      {(scout.recent.length > 0 || scout.archived) && (
        <View className="gap-1.5">
          <GroupLabel className="mx-1">Scout</GroupLabel>
          <ListGroup>
            {scout.recent.map((run) => (
              <ScoutRunRow key={run.id} run={run} onPress={() => router.push(`/shopper/scout/${run.id}` as Href)} onChanged={scout.refresh} />
            ))}
            {scout.archived && (
              <ListItem onPress={() => router.push('/shopper/scout/archived' as Href)} accessibilityRole="button">
                <View className="size-9 items-center justify-center rounded-[11px] bg-muted">
                  <Archive size={18} className="text-muted-foreground" />
                </View>
                <ListItemContent>
                  <ListItemTitle>Archived</ListItemTitle>
                  <ListItemMeta>
                    <Text className="text-caption text-muted-foreground">{scout.archived}</Text>
                  </ListItemMeta>
                </ListItemContent>
              </ListItem>
            )}
          </ListGroup>
        </View>
      )}

      {page.empty ? (
        <EmptyState
          icon={ShoppingBag}
          title="Nothing on the list yet"
          description="Add something you want to buy. Rooftap watches the price and tells you when it's a good deal."
        >
          <FirstSteps moduleId="shopper" add={{ label: 'Add something', onPress: openAdd }} />
        </EmptyState>
      ) : (
        <>
          <SegmentedControl accessibilityLabel="Show" value={tab} onChange={page.setTab} options={SHOPPER_TABS} />
          {rows.length === 0 && (
            <Text className="px-1 py-8 text-center text-sm text-muted-foreground">{page.nothingHere}</Text>
          )}
        </>
      )}
    </PageListTop>
  );

  const renderItem: ListRenderItem<SectionRow<ShopperRowSummary>> = ({ item: row }) => {
    if (row.kind === 'group-header') return null;
    return (
      <ListSlice card={cards.get(row.id) ?? row.id} pos={row.pos}>
        <WantRow row={row.item} currency={currency} onPress={() => router.push(`/shopper/${row.item.want.id}` as Href)} />
      </ListSlice>
    );
  };

  return (
    <ScreenBackground>
      <PageList
        head={head}
        data={flatData}
        keyExtractor={(row) => row.id}
        getItemType={(row) => row.kind}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        contentContainerStyle={{ paddingBottom: 32 }}
      />
      {scout.sheet.value && (
        <ScoutBriefSheet open={scout.sheet.open} onOpenChange={(open) => !open && scout.sheet.hide()} currency={currency} prefill={scout.sheet.value.prefill} />
      )}
      {addSheet.value && (
        <WantFormSheet open={addSheet.open} onOpenChange={(open) => !open && addSheet.hide()} groupId={group.id} currency={currency} onSave={page.save} />
      )}
    </ScreenBackground>
  );
}

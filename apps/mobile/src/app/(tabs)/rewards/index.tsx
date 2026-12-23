// Rewards: the household's loyalty cards and memberships, built around one
// moment: standing in a shop, which card works here? The Cards tab opens on
// that question (a store search) over the wallet; typing a store swaps the
// Hero to the answer, best perk first (H1). The Perks tab lists what the
// cards get you, ending soon first. Tapping a card opens it ready to scan.
// Web twin: apps/web/src/app/rewards/page.tsx.
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LayoutDashboard, Plus, WalletCards, WifiOff } from '@homeup/ui/src/icons';
import {
  Button,
  EmptyState,
  HeroLede,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  ScreenBackground,
  SegmentedControl,
  SectionSearchBar,
  Text,
  useRowMenuSheet, GroupLabel, SkeletonPage } from '@homeup/ui';
import {
  REWARDS_PANELS,
  REWARDS_TABS,
  useSavedScreenPanels,
  useRewardsPage,
  useSheetValue,
  storeMatchMeta,
  cardFaceColor,
  cardHolderLabel,
  currencySymbol,
  perkEndsCaption,
  perkListGroups,
  perkRowMeta,
  perkValueLabel,
  useHouseholdCurrency,
  useRewards,
  type RewardPerk,
  type RewardScheme,
  type StoreMatch,
  pageReady,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { useSettingsApp } from '@/lib/use-save-settings';
import { NoGroupScreen } from '@/components/no-group-screen';
import { MiniFace } from '@/features/rewards/card-face';
import { BestCardPanel, RewardsKpiGrid, WalletItem } from '@/features/rewards/wallet-desk';
import { PanelsSheet } from '@/components/panels-sheet';
import { CardSheet } from '@/features/rewards/card-sheet';
import { CardFormSheet } from '@/features/rewards/card-form-sheet';
import { SchemeSheet } from '@/features/rewards/scheme-sheet';
import { Chip } from '@/features/rewards/chip';
import { FirstSteps } from '@/components/first-steps';

export default function RewardsScreen() {
  const insets = useSafeAreaInsets();
  const { group, currentUserId, isOnline, loading: cacheLoading, userSettings } = useDataCache();
  const { panels, sheet: panelsSheet, choose: choosePanels } = useSavedScreenPanels('rewards', REWARDS_PANELS, userSettings?.screen_panels, useSettingsApp());
  const currency = useHouseholdCurrency();
  const symbol = currencySymbol(currency);
  const rewards = useRewards(group?.id, currentUserId);
  const cardSheet = useSheetValue<string>();
  const formSheet = useSheetValue<{ id: string | null }>();
  const schemeSheet = useSheetValue<string>();
  const rowMenu = useRowMenuSheet();

  const page = useRewardsPage({
    rewards,
    currentUserId,
    show: { card: cardSheet.show, form: (id) => formSheet.show({ id }), scheme: schemeSheet.show },
  });
  const { today, tab, setTab, query, setQuery, matches, livePerks, ending, quickStores, schemeById, partnerName, searching, topWithCard, lede, kpis, best } = page;
  const { cards, schemes, partners, perks } = rewards;

  if (cacheLoading || !pageReady(rewards.loaded, cards)) {
    return (
      <SkeletonPage />
    );
  }
  if (!group) return <NoGroupScreen />;

  const shown = cardSheet.value ? cards.find((c) => c.id === cardSheet.value) : undefined;
  const editingCard = formSheet.value?.id ? cards.find((c) => c.id === formSheet.value?.id) : undefined;
  const openScheme = schemeSheet.value ? schemeById.get(schemeSheet.value) : undefined;

  return (
    <ScreenBackground>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 16, paddingBottom: 32, gap: 16 }}
      >
        <View className="flex-row items-center justify-between gap-3">
          <Text numberOfLines={1} className="shrink text-micro-label uppercase text-muted-foreground">
            Rewards
          </Text>
          <View className="shrink-0 flex-row items-center gap-1.5">
            {!isOnline && (
              <View className="flex-row items-center gap-1 pr-0.5">
                <WifiOff size={12} className="shrink-0 text-muted-foreground" />
                <Text className="text-xs text-muted-foreground">Offline</Text>
              </View>
            )}
            {cards.length > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel="Choose panels" onPress={choosePanels} className="size-9 items-center justify-center rounded-full">
                <LayoutDashboard size={18} className="text-muted-foreground" />
              </Pressable>
            )}
            <Button size="sm" onPress={() => formSheet.show({ id: null })}>
              <Plus size={14} className="text-primary-foreground" />
              <Text className="text-sm font-medium text-primary-foreground">Add</Text>
            </Button>
          </View>
        </View>
        <HeroLede value={lede.value} label={lede.label} caption={lede.caption} />

        {cards.length === 0 && schemes.length === 0 ? (
          <EmptyState
            icon={WalletCards}
            title="No cards yet"
            description="Add your loyalty cards and memberships, and the stores they work at. Then look up any store to see which card to use."
          >
            <FirstSteps moduleId="rewards" add={{ label: 'Add a card', onPress: () => formSheet.show({ id: null }) }} />
          </EmptyState>
        ) : (
          <>
            <SegmentedControl accessibilityLabel="Show" value={tab} onChange={setTab} options={REWARDS_TABS} />

            {tab === 'cards' && (
              <>
                <SectionSearchBar value={query} onChange={setQuery} placeholder="Which store are you at?" />
                {!query && quickStores.length > 0 && (
                  <View className="flex-row flex-wrap gap-1.5">
                    {quickStores.map((name) => (
                      <Chip key={name} label={name} onPress={() => setQuery(name)} />
                    ))}
                  </View>
                )}

                {searching ? (
                  matches.length === 0 ? (
                    <Text className="px-1 py-6 text-center text-sm text-muted-foreground">
                      None of your cards list {query.trim()}. Open a card and add it to its stores.
                    </Text>
                  ) : (
                    <>
                      <ListGroup>
                        {matches.map((m) => (
                          <MatchRow key={m.scheme.id} match={m} symbol={symbol} onPress={() => page.showMatch(m)} />
                        ))}
                      </ListGroup>
                      {topWithCard && (
                        <Button className="h-12" onPress={() => page.showMatch(topWithCard)}>
                          <WalletCards size={18} className="text-primary-foreground" />
                          <Text className="text-[15px] font-semibold text-primary-foreground">Show {topWithCard.scheme.name} card</Text>
                        </Button>
                      )}
                    </>
                  )
                ) : query.trim().length === 1 ? null : (
                  panels.arranged
                    .filter((p) => p.shown)
                    .map((panel) =>
                      panel.id === 'kpis' ? (
                        <RewardsKpiGrid key="kpis" kpis={kpis} />
                      ) : panel.id === 'best' ? (
                        <BestCardPanel key="best" {...best} />
                      ) : (
                        <View key="wallet" className="gap-2.5">
                          {page.faces.map((face) => (
                            <WalletItem
                              key={face.card.id}
                              color={face.color}
                              title={face.title}
                              holder={face.holder}
                              detail={face.detail}
                              stats={face.stats}
                              onPress={face.show}
                              onLongPress={() => rowMenu.open(face.menu())}
                            />
                          ))}
                          {page.faces.length === 0 && (
                            <Text className="px-1 py-6 text-center text-sm text-muted-foreground">No cards yet. Add one to show it at the till.</Text>
                          )}
                        </View>
                      ),
                    )
                )}
              </>
            )}

            {tab === 'perks' && (
              <PerksList
                perks={livePerks}
                ending={ending}
                schemes={schemes}
                partnerName={partnerName}
                symbol={symbol}
                today={today}
                onOpen={(perk) => schemeSheet.show(perk.scheme_id)}
              />
            )}
          </>
        )}
      </ScrollView>
      <PanelsSheet {...panelsSheet} />
      {rowMenu.sheet}

      {shown && (
        <CardSheet
          open={cardSheet.open}
          onOpenChange={(next) => !next && cardSheet.hide()}
          card={shown}
          scheme={rewards.schemeOf(shown)}
          partners={partners}
          perks={perks}
          holder={cardHolderLabel(shown)}
          onEditCard={() => cardSheet.hide(() => formSheet.show({ id: shown.id }))}
          onEditScheme={() => cardSheet.hide(() => page.editStores(shown))}
        />
      )}

      {formSheet.value && (
        <CardFormSheet
          key={formSheet.value.id ?? 'new'}
          open={formSheet.open}
          onOpenChange={(next) => !next && formSheet.hide()}
          card={editingCard}
          rewards={rewards}
          groupId={group.id}
          currentUserId={currentUserId}
          onSaved={(card) => formSheet.hide(() => cardSheet.show(card.id))}
        />
      )}

      {openScheme && (
        <SchemeSheet
          key={openScheme.id}
          open={schemeSheet.open}
          onOpenChange={(next) => !next && schemeSheet.hide()}
          scheme={openScheme}
          rewards={rewards}
          groupId={group.id}
        />
      )}
    </ScreenBackground>
  );
}

function MatchRow({ match, symbol, onPress }: { match: StoreMatch; symbol: string; onPress: () => void }) {
  const { scheme, best } = match;
  return (
    <ListItem onPress={onPress} accessibilityRole="button">
      <MiniFace color={cardFaceColor(scheme)} />
      <ListItemContent>
        <ListItemTitle>{scheme.name}</ListItemTitle>
        <ListItemMeta>
          <Text numberOfLines={1} className="text-caption text-muted-foreground">
            {storeMatchMeta(match)}
          </Text>
        </ListItemMeta>
      </ListItemContent>
      {best && <Text className="shrink-0 text-sm font-medium tabular-nums text-foreground">{perkValueLabel(best, symbol) ?? best.title}</Text>}
    </ListItem>
  );
}

function PerksList({
  perks,
  ending,
  schemes,
  partnerName,
  symbol,
  today,
  onOpen,
}: {
  perks: RewardPerk[];
  ending: RewardPerk[];
  schemes: RewardScheme[];
  partnerName: Map<string, string>;
  symbol: string;
  today: string;
  onOpen: (perk: RewardPerk) => void;
}) {
  if (perks.length === 0) {
    return <Text className="px-1 py-8 text-center text-sm text-muted-foreground">No perks yet. Open a card and add what it gets you.</Text>;
  }
  const groups = perkListGroups(perks, ending, schemes);
  const schemeName = new Map(schemes.map((s) => [s.id, s.name]));

  const row = (perk: RewardPerk, showScheme: boolean) => {
    const endsCaption = perkEndsCaption(perk.valid_until, today);
    const meta = perkRowMeta(perk, { showScheme, schemeName, partnerName });
    return (
      <ListItem key={perk.id} onPress={() => onOpen(perk)} accessibilityRole="button">
        <ListItemContent>
          <ListItemTitle>{perk.title}</ListItemTitle>
          <ListItemMeta>
            <Text numberOfLines={1} className="shrink text-caption text-muted-foreground">
              {meta}
            </Text>
            {!!endsCaption && <Text className="shrink-0 text-caption text-warning">{endsCaption}</Text>}
          </ListItemMeta>
        </ListItemContent>
        <Text className="shrink-0 text-sm font-medium tabular-nums text-foreground">{perkValueLabel(perk, symbol) ?? ''}</Text>
      </ListItem>
    );
  };

  return (
    <View className="gap-4">
      {ending.length > 0 && (
        <View className="gap-1.5">
          <GroupLabel className="mx-1">Ending soon</GroupLabel>
          <ListGroup>{ending.map((p) => row(p, true))}</ListGroup>
        </View>
      )}
      {groups.map((g) => (
        <View key={g.scheme.id} className="gap-1.5">
          <GroupLabel className="mx-1">{g.scheme.name}</GroupLabel>
          <ListGroup>{g.perks.map((p) => row(p, false))}</ListGroup>
        </View>
      ))}
    </View>
  );
}

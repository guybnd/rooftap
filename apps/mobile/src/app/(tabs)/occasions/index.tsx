// Occasions: birthdays, anniversaries and other days, the gift ideas for
// them, and everyone's wishlists. The lede is the next day coming up (H1);
// under it, the ideas for the occasion in focus, then every occasion, then
// the wishlists. A gift kept from someone never reaches their device (the
// database drops it), so on their own day a member sees only their wishlist.
// Web twin: apps/web/src/app/occasions/page.tsx.
import * as React from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { ChevronDown, Gift, LayoutDashboard, Plus } from '@homeup/ui/src/icons';
import {
  AddButton,
  EmptyState,
  LeadingTile,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  ScreenBackground,
  Text,
  useRowMenuSheet,
  GroupLabel,
  SkeletonPage,
  PageHead,
  OfflineNote,
} from '@homeup/ui';
import {
  OCCASIONS_PANELS,
  OCCASIONS_PREVIEW,
  occasionPeople,
  occasionsKpis,
  occasionsRibbon,
  personName,
  useSavedScreenPanels,
  useSheetValue,
  confirmRemoveIdea,
  formatMoney,
  giftIdeaRowMenu,
  ideaRowMeta,
  memberFirstName,
  occasionFocusView,
  occasionSubtitle,
  occasionTitle,
  pastGiftsLine,
  occasionWhenLabel,
  setIdeaStatus,
  takenBy,
  useListPreviews,
  useModules,
  useOccasions,
  useOccasionsScreen,
  wishMeta,
  wishTakenLabel,
  type GiftIdea,
  type Occasion,
  type OccasionsApi,
  type WishlistItem,
  pageReady,
  type MemberProfiles,
} from '@homeup/core';
import { useFoldedBarClearance } from '@/components/folded-bar';
import { PageScroll } from '@/components/page-scroll';
import { useDataCache } from '@/lib/data-cache';
import { useOpenLink } from '@/lib/use-open-link';
import { useSettingsApp } from '@/lib/use-save-settings';
import { NoGroupScreen } from '@/components/no-group-screen';
import { IdeaCard } from '@/features/occasions/idea-card';
import { IdeaFormSheet } from '@/features/occasions/idea-form-sheet';
import { OccasionFormSheet } from '@/features/occasions/occasion-form-sheet';
import { WishFormSheet } from '@/features/occasions/wish-form-sheet';
import { FirstSteps } from '@/components/first-steps';
import { PanelsSheet } from '@/components/panels-sheet';
import { OccasionsKpiGrid, OccasionsRibbon, PeopleCards } from '@/features/occasions/occasions-desk';
import { FOCUS_SCROLL_DELAY_MS, useFocusId } from '@/components/focus-flash';

type Previews = ReturnType<typeof useListPreviews>;


export default function OccasionsScreen() {
  const { group, groupMembers, memberProfiles, currentUserId, loading: cacheLoading, userSettings } = useDataCache();
  const modules = useModules();
  const { panels, sheet: panelsSheet, choose: choosePanels } = useSavedScreenPanels('occasions', OCCASIONS_PANELS, userSettings?.screen_panels, useSettingsApp());
  const scrollRef = React.useRef<ScrollView>(null);
  const listY = React.useRef(0);
  const features = React.useMemo(
    () => ({ costs: modules.feature('occasions.costs'), shopper: modules.feature('occasions.shopper') }),
    [modules],
  );
  const api = useOccasions(group?.id, currentUserId, features);
  const { today, focus, setFocusId, mine, othersLists, lede, empty } = useOccasionsScreen(api, currentUserId);

  const occasionSheet = useSheetValue<{ id: string | null }>();
  const ideaSheet = useSheetValue<{ id: string | null; occasionId: string | null }>();
  const wishSheet = useSheetValue<{ id: string | null }>();
  const ideaCard = useSheetValue<{ id: string }>();
  const rowMenu = useRowMenuSheet();
  const previews = useListPreviews();
  const kpis = React.useMemo(
    () => occasionsKpis({ occasions: api.occasions, ideas: api.ideas, wishlist: api.wishlist, me: currentUserId, today }),
    [api.occasions, api.ideas, api.wishlist, currentUserId, today],
  );
  const ribbon = React.useMemo(() => occasionsRibbon(api.occasions, today), [api.occasions, today]);
  const people = React.useMemo(
    () => occasionPeople({ occasions: api.occasions, ideas: api.ideas, wishlist: api.wishlist, me: currentUserId, profiles: memberProfiles, today }),
    [api.occasions, api.ideas, api.wishlist, currentUserId, memberProfiles, today],
  );
  const barClearance = useFoldedBarClearance();
  const openOccasion = (id: string) => {
    setFocusId(id);
    scrollRef.current?.scrollTo({ y: Math.max(0, listY.current - barClearance), animated: true });
  };
  // A link to one occasion (?focus=<id>, the Assistant's rows) opens it, once it has loaded.
  useFocusId();
  useOpenLink('focus', openOccasion, { ready: (id) => api.occasions.some((o) => o.id === id), delayMs: FOCUS_SCROLL_DELAY_MS });

  if (cacheLoading || !pageReady(api.loaded, api.occasions)) {
    return (
      <SkeletonPage />
    );
  }
  if (!group || !currentUserId) return <NoGroupScreen />;

  const editingOccasion = occasionSheet.value?.id ? api.occasionById.get(occasionSheet.value.id) : undefined;
  const editingIdea = ideaSheet.value?.id ? api.ideas.find((i) => i.id === ideaSheet.value?.id) : undefined;
  const ideaOccasion = ideaSheet.value?.occasionId ? api.occasionById.get(ideaSheet.value.occasionId) ?? null : null;
  const occasionRows = previews.rows('occasions', api.occasions, OCCASIONS_PREVIEW.occasions);
  const mineRows = previews.rows('mine', mine, OCCASIONS_PREVIEW.wishes);
  const editingWish = wishSheet.value?.id ? api.wishlist.find((w) => w.id === wishSheet.value?.id) : undefined;

  return (
    <ScreenBackground>
      <PageScroll
        head={
          <PageHead
            title="Occasions"
            actions={
              <>
                <OfflineNote />
                {!empty && (
                  <Pressable accessibilityRole="button" accessibilityLabel="Choose panels" onPress={choosePanels} className="size-9 items-center justify-center rounded-full">
                    <LayoutDashboard size={18} className="text-muted-foreground" />
                  </Pressable>
                )}
                <AddButton onPress={() => occasionSheet.show({ id: null })} accessibilityLabel="Add an occasion" />
              </>
            }
            value={lede.value}
            label={lede.label}
            caption={lede.caption}
          />
        }
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: 32, gap: 16 }}
      >
        {empty ? (
          <EmptyState
            icon={Gift}
            title="No occasions yet"
            description="Add birthdays and other days to plan gifts for. A gift idea can be kept from the person it's for, so the surprise holds."
          >
            <FirstSteps moduleId="occasions" add={{ label: 'Add an occasion', onPress: () => occasionSheet.show({ id: null }) }} />
          </EmptyState>
        ) : (
          panels.arranged
            .filter((p) => p.shown)
            .map((panel) =>
              panel.id === 'kpis' ? (
                <OccasionsKpiGrid key="kpis" kpis={kpis} nameOf={(o) => personName({ userId: o.person_id, name: o.person_name }, memberProfiles) ?? o.title} />
              ) : panel.id === 'year' ? (
                <OccasionsRibbon
                  key="year"
                  marks={ribbon.marks}
                  months={ribbon.months}
                  labelOf={(m) => personName({ userId: m.occasion.person_id, name: m.occasion.person_name }, memberProfiles) ?? m.occasion.title}
                  onOpen={(m) => openOccasion(m.occasion.id)}
                />
              ) : panel.id === 'people' ? (
                <PeopleCards key="people" people={people} onOpen={(p) => openOccasion(p.occasion.id)} />
              ) : (
                <View key="list" className="gap-4" onLayout={(e) => (listY.current = e.nativeEvent.layout.y)}>
                  {focus && (
                    <FocusBlock
                      occasion={focus}
                      api={api}
                      me={currentUserId}
                      profiles={memberProfiles}
                      onEditOccasion={() => occasionSheet.show({ id: focus.id })}
                      onAddIdea={() => ideaSheet.show({ id: null, occasionId: focus.id })}
                      onOpenIdea={(idea) => ideaCard.show({ id: idea.id })}
                      onHoldIdea={(idea) =>
                        rowMenu.open(
                          giftIdeaRowMenu(idea, {
                            onOpen: () => ideaCard.show({ id: idea.id }),
                            onOpenLink: (url) => void Linking.openURL(url),
                            onStatus: (status) => setIdeaStatus(api, idea, status),
                            onEdit: () => ideaSheet.show({ id: idea.id, occasionId: idea.occasion_id }),
                            onRemove: () => void confirmRemoveIdea(api, idea),
                          }),
                        )
                      }
                      previews={previews}
                    />
                  )}

                  {api.occasions.length > 0 && (
                    <View className="gap-1.5">
                      <GroupLabel className="mx-1">Occasions</GroupLabel>
                      <ListGroup cap={false}>
                        {occasionRows.shown.map((o) => (
                          <ListItem
                            key={o.id}
                            onPress={() => setFocusId(o.id)}
                            accessibilityRole="button"
                            accessibilityState={{ selected: focus?.id === o.id }}
                            className={focus?.id === o.id ? 'bg-muted/40' : undefined}
                          >
                            <LeadingTile sectionId="occasions" Icon={Gift} size="md" />
                            <ListItemContent>
                              <ListItemTitle>{occasionTitle(o, currentUserId)}</ListItemTitle>
                              <ListItemMeta>
                                <Text numberOfLines={1} className="text-caption text-muted-foreground">
                                  {occasionSubtitle(o, api.ideas, currentUserId, memberProfiles, today)}
                                </Text>
                              </ListItemMeta>
                            </ListItemContent>
                            <Text className="shrink-0 text-sm tabular-nums text-muted-foreground">{occasionWhenLabel(o, today)}</Text>
                          </ListItem>
                        ))}
                        <ShowAllRow rows={occasionRows} onToggle={() => previews.toggle('occasions')} />
                      </ListGroup>
                    </View>
                  )}

                  <View className="gap-1.5">
                    <View className="flex-row items-baseline justify-between gap-2 px-1">
                      <GroupLabel>My wishlist</GroupLabel>
                      <Text className="text-[11px] text-muted-foreground">Everyone can see this</Text>
                    </View>
                    <ListGroup cap={false}>
                      {mineRows.shown.map((w) => (
                        <ListItem key={w.id} onPress={() => wishSheet.show({ id: w.id })} accessibilityRole="button">
                          <ListItemContent>
                            <ListItemTitle>{w.title}</ListItemTitle>
                            {!!w.notes && (
                              <ListItemMeta>
                                <Text numberOfLines={1} className="text-caption text-muted-foreground">
                                  {w.notes}
                                </Text>
                              </ListItemMeta>
                            )}
                          </ListItemContent>
                          {!!w.price_cents && <Text className="shrink-0 text-sm tabular-nums text-muted-foreground">{formatMoney(w.price_cents)}</Text>}
                        </ListItem>
                      ))}
                      <ShowAllRow rows={mineRows} onToggle={() => previews.toggle('mine')} />
                      <ListItem onPress={() => wishSheet.show({ id: null })} accessibilityRole="button">
                        <Plus size={18} className="shrink-0 text-primary" />
                        <ListItemContent>
                          <ListItemTitle className="text-primary">{mine.length ? 'Add to your wishlist' : 'Start your wishlist'}</ListItemTitle>
                        </ListItemContent>
                      </ListItem>
                    </ListGroup>
                  </View>

                  {othersLists.map(([userId, items]) => (
                    <OtherWishlist key={userId} userId={userId} items={items} api={api} me={currentUserId} profiles={memberProfiles} previews={previews} />
                  ))}
                </View>
              ),
            )
        )}
      </PageScroll>
      <PanelsSheet {...panelsSheet} />

      {occasionSheet.value && (
        <OccasionFormSheet
          key={occasionSheet.value.id ?? 'new'}
          open={occasionSheet.open}
          onOpenChange={(open) => !open && occasionSheet.hide()}
          occasion={editingOccasion}
          api={api}
          groupId={group.id}
          currentUserId={currentUserId}
          members={groupMembers}
          profiles={memberProfiles}
          onSaved={(o) => setFocusId(o.id)}
          calendar={modules.feature('calendar.occasions') && modules.server('occasions.calendar')}
        />
      )}

      {ideaCard.value && (
        <IdeaCard
          key={ideaCard.value.id}
          ideaId={ideaCard.value.id}
          open={ideaCard.open}
          onOpenChange={(open) => !open && ideaCard.hide()}
          onEditAll={(idea) => {
            ideaCard.hide();
            ideaSheet.show({ id: idea.id, occasionId: idea.occasion_id });
          }}
          api={api}
          currentUserId={currentUserId}
          members={groupMembers}
          profiles={memberProfiles}
          features={features}
        />
      )}

      {rowMenu.sheet}

      {ideaSheet.value && (
        <IdeaFormSheet
          key={ideaSheet.value.id ?? 'new'}
          open={ideaSheet.open}
          onOpenChange={(open) => !open && ideaSheet.hide()}
          idea={editingIdea}
          occasion={ideaOccasion}
          api={api}
          groupId={group.id}
          currentUserId={currentUserId}
          members={groupMembers}
          profiles={memberProfiles}
          features={features}
        />
      )}

      {wishSheet.value && (
        <WishFormSheet
          key={wishSheet.value.id ?? 'new'}
          open={wishSheet.open}
          onOpenChange={(open) => !open && wishSheet.hide()}
          item={editingWish}
          api={api}
          groupId={group.id}
          currentUserId={currentUserId}
        />
      )}
    </ScreenBackground>
  );
}

/** The occasion in focus: its ideas and budget, or on your own day only a note. */
function FocusBlock({
  occasion,
  api,
  me,
  profiles,
  onEditOccasion,
  onAddIdea,
  onOpenIdea,
  onHoldIdea,
  previews,
}: {
  occasion: Occasion;
  api: OccasionsApi;
  me: string;
  profiles: MemberProfiles;
  onEditOccasion: () => void;
  onAddIdea: () => void;
  onOpenIdea: (idea: GiftIdea) => void;
  /** A long press: the row menu, with Edit. */
  onHoldIdea: (idea: GiftIdea) => void;
  previews: Previews;
}) {
  const { own, ideas, allKept, heading, title, line, budget, past } = occasionFocusView(occasion, api.ideas, me, profiles, api.today);
  const ideaRows = previews.rows(`ideas:${occasion.id}`, ideas, OCCASIONS_PREVIEW.ideas);
  const ideaRow = (idea: GiftIdea) => (
    <ListItem key={idea.id} onPress={() => onOpenIdea(idea)} onLongPress={() => onHoldIdea(idea)} accessibilityRole="button">
      <ListItemContent>
        <ListItemTitle>{idea.title}</ListItemTitle>
        <ListItemMeta>
          <Text numberOfLines={1} className="text-caption text-muted-foreground">
            {ideaRowMeta(idea, occasion, profiles, allKept)}
          </Text>
        </ListItemMeta>
      </ListItemContent>
    </ListItem>
  );

  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between gap-2 px-1">
        <GroupLabel className="shrink">{heading}</GroupLabel>
        <Pressable onPress={onEditOccasion} accessibilityRole="button" hitSlop={8} className="min-h-9 justify-center">
          <Text className="text-[12.5px] font-medium text-primary">Edit</Text>
        </Pressable>
      </View>
      {own ? (
        <View className="items-center gap-1 rounded-xl bg-muted/30 px-4 py-6">
          <Gift size={20} className="text-muted-foreground" />
          <Text className="text-center text-sm text-muted-foreground">Nothing to see here. Your wishlist is where you can drop hints.</Text>
        </View>
      ) : (
        <ListGroup cap={false}>
          <ListItem>
            <ListItemContent>
              <ListItemTitle>{title}</ListItemTitle>
              <ListItemMeta>
                <Text numberOfLines={1} className="text-caption text-muted-foreground">
                  {line}
                </Text>
              </ListItemMeta>
            </ListItemContent>
            {!!budget && <Text className="shrink-0 text-sm tabular-nums text-muted-foreground">{budget}</Text>}
          </ListItem>
          {ideaRows.shown.map(ideaRow)}
          <ShowAllRow rows={ideaRows} onToggle={() => previews.toggle(`ideas:${occasion.id}`)} />
          <ListItem onPress={onAddIdea} accessibilityRole="button">
            <Plus size={18} className="shrink-0 text-primary" />
            <ListItemContent>
              <ListItemTitle className="text-primary">Add a gift idea</ListItemTitle>
            </ListItemContent>
          </ListItem>
          {past.map((year) => {
            const key = `past:${occasion.id}:${year.day}`;
            const open = previews.isOpen(key);
            return (
              <React.Fragment key={key}>
                <ListItem onPress={() => previews.toggle(key)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
                  <ListItemContent>
                    <ListItemTitle>{year.label}</ListItemTitle>
                    <ListItemMeta>
                      <Text numberOfLines={1} className="text-caption text-muted-foreground">
                        {pastGiftsLine(year)}
                      </Text>
                    </ListItemMeta>
                  </ListItemContent>
                  {year.spentCents > 0 && <Text className="shrink-0 text-sm tabular-nums text-muted-foreground">{formatMoney(year.spentCents)}</Text>}
                  <ChevronDown size={16} className="shrink-0 text-muted-foreground" style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
                </ListItem>
                {open && year.ideas.map(ideaRow)}
              </React.Fragment>
            );
          })}
        </ListGroup>
      )}
    </View>
  );
}

/** The fold under a long list: "Show 3 more", then "Show less". */
function ShowAllRow({ rows, onToggle }: { rows: { more: number; open: boolean; foldable: boolean }; onToggle: () => void }) {
  if (!rows.foldable) return null;
  return (
    <ListItem onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: rows.open }}>
      <ChevronDown size={18} className="shrink-0 text-primary" style={rows.open ? { transform: [{ rotate: '180deg' }] } : undefined} />
      <ListItemContent>
        <ListItemTitle className="text-primary">{rows.open ? 'Show less' : `Show ${rows.more} more`}</ListItemTitle>
      </ListItemContent>
    </ListItem>
  );
}

/** Another member's wishlist, with "I'll get this" on each wish nobody has taken. */
function OtherWishlist({
  userId,
  items,
  api,
  me,
  profiles,
  previews,
}: {
  userId: string;
  items: WishlistItem[];
  api: OccasionsApi;
  me: string;
  profiles: MemberProfiles;
  previews: Previews;
}) {
  const name = memberFirstName(userId, profiles);
  const rows = previews.rows(`wishes:${userId}`, items, OCCASIONS_PREVIEW.wishes);
  return (
    <View className="gap-1.5">
      <GroupLabel className="mx-1">{name}&apos;s wishlist</GroupLabel>
      <ListGroup>
        {rows.shown.map((w) => {
          const taken = takenBy(w, api.ideas);
          const meta = wishMeta(w);
          return (
            <ListItem
              key={w.id}
              onPress={w.url ? () => void Linking.openURL(w.url!) : undefined}
              accessibilityRole={w.url ? 'link' : undefined}
            >
              <ListItemContent>
                <ListItemTitle>{w.title}</ListItemTitle>
                {!!meta && (
                  <ListItemMeta>
                    <Text numberOfLines={1} className="text-caption text-muted-foreground">
                      {meta}
                    </Text>
                  </ListItemMeta>
                )}
              </ListItemContent>
              {taken ? (
                <Text className="shrink-0 text-xs text-muted-foreground">
                  {wishTakenLabel(taken, me, profiles)}
                </Text>
              ) : (
                <Pressable
                  onPress={() => api.takeWish(w)}
                  accessibilityRole="button"
                  hitSlop={4}
                  className="min-h-9 shrink-0 justify-center rounded-full bg-muted px-3"
                >
                  <Text className="text-[12.5px] font-medium text-foreground">I&apos;ll get this</Text>
                </Pressable>
              )}
            </ListItem>
          );
        })}
        <ShowAllRow rows={rows} onToggle={() => previews.toggle(`wishes:${userId}`)} />
      </ListGroup>
      <Text className="px-1 text-[11px] text-muted-foreground">{name} won&apos;t see who is getting what.</Text>
    </View>
  );
}

// Occasions: birthdays, anniversaries and other days, the gift ideas for
// them, and everyone's wishlists. The lede is the next day coming up (H1);
// under it, the ideas for the occasion in focus, then every occasion, then
// the wishlists. A gift kept from someone never reaches their device (the
// database drops it), so on their own day a member sees only their wishlist.
// What the page shows and does is core useOccasionsPage.
// Web twin: apps/web/src/app/occasions/page.tsx.
import * as React from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { Gift, LayoutDashboard, Plus } from '@homeup/ui/src/icons';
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
  FoldChevron,
} from '@homeup/ui';
import { useOccasionsPage, type FoldedRows, type GiftIdeaRow, type OccasionFocus, type OtherWishRow } from '@homeup/core';
import { useFoldedBarClearance } from '@/components/folded-bar';
import { PageScroll } from '@/components/page-scroll';
import { useDataCache } from '@/lib/data-cache';
import { useOpenLink } from '@/lib/use-open-link';
import { NoGroupScreen } from '@/components/no-group-screen';
import { IdeaCard } from '@/features/occasions/idea-card';
import { IdeaFormSheet } from '@/features/occasions/idea-form-sheet';
import { OccasionFormSheet } from '@/features/occasions/occasion-form-sheet';
import { WishFormSheet } from '@/features/occasions/wish-form-sheet';
import { FirstSteps } from '@/components/first-steps';
import { PanelsSheet } from '@/components/panels-sheet';
import { OccasionsKpiGrid, OccasionsRibbon, PeopleCards } from '@/features/occasions/occasions-desk';
import { FOCUS_SCROLL_DELAY_MS, useFocusId } from '@/components/focus-flash';

export default function OccasionsScreen() {
  const { group, groupMembers, memberProfiles, currentUserId, loading, userSettings } = useDataCache();
  const scrollRef = React.useRef<ScrollView>(null);
  const listY = React.useRef(0);
  const barClearance = useFoldedBarClearance();
  const page = useOccasionsPage({
    group,
    currentUserId,
    memberProfiles,
    userSettings,
    loading,
    openUrl: (url) => void Linking.openURL(url),
    showList: () => scrollRef.current?.scrollTo({ y: Math.max(0, listY.current - barClearance), animated: true }),
  });
  const { lede, focus, occasions, mine, occasionSheet, ideaCard, ideaSheet, wishSheet } = page;
  const rowMenu = useRowMenuSheet();
  // A link to one occasion (?focus=<id>, the Assistant's rows) opens it, once it has loaded.
  useFocusId();
  useOpenLink('focus', page.openOccasion, { ready: (id) => page.api.occasionById.has(id), delayMs: FOCUS_SCROLL_DELAY_MS });

  if (!page.ready) return <SkeletonPage />;
  if (!group || !currentUserId) return <NoGroupScreen />;

  return (
    <ScreenBackground>
      <PageScroll
        head={
          <PageHead
            title="Occasions"
            actions={
              <>
                <OfflineNote />
                {!page.empty && (
                  <Pressable accessibilityRole="button" accessibilityLabel="Choose panels" onPress={page.choosePanels} className="size-9 items-center justify-center rounded-full">
                    <LayoutDashboard size={18} className="text-muted-foreground" />
                  </Pressable>
                )}
                <AddButton onPress={page.addOccasion} accessibilityLabel="Add an occasion" />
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
        {page.empty ? (
          <EmptyState
            icon={Gift}
            title="No occasions yet"
            description="Add birthdays and other days to plan gifts for. A gift idea can be kept from the person it's for, so the surprise holds."
          >
            <FirstSteps moduleId="occasions" add={{ label: 'Add an occasion', onPress: page.addOccasion }} />
          </EmptyState>
        ) : (
          page.panels.map((panel) =>
              panel.id === 'kpis' ? (
                <OccasionsKpiGrid key="kpis" kpis={page.kpis} nameOf={page.nameOf} />
              ) : panel.id === 'year' ? (
                <OccasionsRibbon
                  key="year"
                  marks={page.ribbon.marks}
                  months={page.ribbon.months}
                  labelOf={(m) => page.nameOf(m.occasion)}
                  onOpen={(m) => page.openOccasion(m.occasion.id)}
                />
              ) : panel.id === 'people' ? (
                <PeopleCards key="people" people={page.people} onOpen={(p) => page.openOccasion(p.occasion.id)} />
              ) : (
                <View key="list" className="gap-4" onLayout={(e) => (listY.current = e.nativeEvent.layout.y)}>
                  {focus && <FocusBlock focus={focus} onHoldIdea={(idea) => rowMenu.open(idea.menu())} />}

                  {occasions.rows.length > 0 && (
                    <View className="gap-1.5">
                      <GroupLabel className="mx-1">Occasions</GroupLabel>
                      <ListGroup cap={false}>
                        {occasions.rows.map((o) => (
                          <ListItem
                            key={o.id}
                            onPress={o.pick}
                            accessibilityRole="button"
                            accessibilityState={{ selected: o.current }}
                            className={o.current ? 'bg-muted/40' : undefined}
                          >
                            <LeadingTile sectionId="occasions" Icon={Gift} size="md" />
                            <ListItemContent>
                              <ListItemTitle>{o.title}</ListItemTitle>
                              <ListItemMeta>
                                <Text numberOfLines={1} className="text-caption text-muted-foreground">
                                  {o.subtitle}
                                </Text>
                              </ListItemMeta>
                            </ListItemContent>
                            <Text className="shrink-0 text-sm tabular-nums text-muted-foreground">{o.when}</Text>
                          </ListItem>
                        ))}
                        {showAllRow(occasions.fold)}
                      </ListGroup>
                    </View>
                  )}

                  <View className="gap-1.5">
                    <View className="flex-row items-baseline justify-between gap-2 px-1">
                      <GroupLabel>My wishlist</GroupLabel>
                      <Text className="text-[11px] text-muted-foreground">Everyone can see this</Text>
                    </View>
                    <ListGroup cap={false}>
                      {mine.rows.map((w) => (
                        <ListItem key={w.id} onPress={w.open} accessibilityRole="button">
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
                          {!!w.price && <Text className="shrink-0 text-sm tabular-nums text-muted-foreground">{w.price}</Text>}
                        </ListItem>
                      ))}
                      {showAllRow(mine.fold)}
                      <ListItem onPress={mine.add} accessibilityRole="button" className="items-center">
                        <Plus size={18} className="shrink-0 text-primary" />
                        <ListItemContent>
                          <ListItemTitle className="text-primary">{mine.addLabel}</ListItemTitle>
                        </ListItemContent>
                      </ListItem>
                    </ListGroup>
                  </View>

                  {page.others.map((o) => (
                    <OtherWishlist key={o.userId} {...o} />
                  ))}
                </View>
              ),
            )
        )}
      </PageScroll>
      <PanelsSheet {...page.panelsSheet} />

      {occasionSheet.shown && (
        <OccasionFormSheet
          key={occasionSheet.key}
          open={occasionSheet.open}
          onOpenChange={(open) => !open && occasionSheet.close()}
          occasion={occasionSheet.occasion}
          api={page.api}
          groupId={group.id}
          currentUserId={currentUserId}
          members={groupMembers}
          profiles={memberProfiles}
          onSaved={occasionSheet.onSaved}
          calendar={occasionSheet.calendar}
        />
      )}

      {ideaCard.shown && (
        <IdeaCard
          key={ideaCard.key}
          ideaId={ideaCard.shown.id}
          open={ideaCard.open}
          onOpenChange={(open) => !open && ideaCard.close()}
          onEditAll={ideaCard.editAll}
          api={page.api}
          currentUserId={currentUserId}
          members={groupMembers}
          profiles={memberProfiles}
          features={page.features}
        />
      )}

      {rowMenu.sheet}

      {ideaSheet.shown && (
        <IdeaFormSheet
          key={ideaSheet.key}
          open={ideaSheet.open}
          onOpenChange={(open) => !open && ideaSheet.close()}
          idea={ideaSheet.idea}
          occasion={ideaSheet.occasion}
          api={page.api}
          groupId={group.id}
          currentUserId={currentUserId}
          members={groupMembers}
          profiles={memberProfiles}
          features={page.features}
        />
      )}

      {wishSheet.shown && (
        <WishFormSheet
          key={wishSheet.key}
          open={wishSheet.open}
          onOpenChange={(open) => !open && wishSheet.close()}
          item={wishSheet.item}
          api={page.api}
          groupId={group.id}
          currentUserId={currentUserId}
        />
      )}
    </ScreenBackground>
  );
}

/** The occasion in focus: its ideas and budget, or on your own day only a note. */
function FocusBlock({ focus, onHoldIdea }: { focus: OccasionFocus; onHoldIdea: (idea: GiftIdeaRow) => void }) {
  const ideaRow = (idea: GiftIdeaRow) => (
    <ListItem key={idea.id} onPress={idea.open} onLongPress={() => onHoldIdea(idea)} accessibilityRole="button">
      <ListItemContent>
        <ListItemTitle>{idea.title}</ListItemTitle>
        <ListItemMeta>
          <Text numberOfLines={1} className="text-caption text-muted-foreground">
            {idea.meta}
          </Text>
        </ListItemMeta>
      </ListItemContent>
    </ListItem>
  );

  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between gap-2 px-1">
        <GroupLabel className="shrink">{focus.heading}</GroupLabel>
        <Pressable onPress={focus.edit} accessibilityRole="button" hitSlop={8} className="min-h-9 justify-center">
          <Text className="text-[12.5px] font-medium text-primary">Edit</Text>
        </Pressable>
      </View>
      {focus.own ? (
        <View className="items-center gap-1 rounded-xl bg-muted/30 px-4 py-6">
          <Gift size={20} className="text-muted-foreground" />
          <Text className="text-center text-sm text-muted-foreground">Nothing to see here. Your wishlist is where you can drop hints.</Text>
        </View>
      ) : (
        <ListGroup cap={false}>
          <ListItem>
            <ListItemContent>
              <ListItemTitle>{focus.title}</ListItemTitle>
              <ListItemMeta>
                <Text numberOfLines={1} className="text-caption text-muted-foreground">
                  {focus.line}
                </Text>
              </ListItemMeta>
            </ListItemContent>
            {!!focus.budget && <Text className="shrink-0 text-sm tabular-nums text-muted-foreground">{focus.budget}</Text>}
          </ListItem>
          {focus.ideas.rows.map(ideaRow)}
          {showAllRow(focus.ideas.fold)}
          <ListItem onPress={focus.addIdea} accessibilityRole="button" className="items-center">
            <Plus size={18} className="shrink-0 text-primary" />
            <ListItemContent>
              <ListItemTitle className="text-primary">Add a gift idea</ListItemTitle>
            </ListItemContent>
          </ListItem>
          {focus.past.map((year) => (
            <React.Fragment key={year.key}>
              <ListItem onPress={year.toggle} accessibilityRole="button" accessibilityState={{ expanded: year.open }}>
                <ListItemContent>
                  <ListItemTitle>{year.label}</ListItemTitle>
                  <ListItemMeta>
                    <Text numberOfLines={1} className="text-caption text-muted-foreground">
                      {year.line}
                    </Text>
                  </ListItemMeta>
                </ListItemContent>
                {!!year.spent && <Text className="shrink-0 text-sm tabular-nums text-muted-foreground">{year.spent}</Text>}
                <FoldChevron open={year.open} className="shrink-0 text-muted-foreground" />
              </ListItem>
              {year.ideas.map(ideaRow)}
            </React.Fragment>
          ))}
        </ListGroup>
      )}
    </View>
  );
}

/** The fold under a long list: "Show 3 more", then "Show less". */
function showAllRow(fold: FoldedRows<unknown>['fold']) {
  if (!fold) return null;
  return (
    <ListItem onPress={fold.toggle} accessibilityRole="button" accessibilityState={{ expanded: fold.open }} className="items-center">
      <FoldChevron open={fold.open} size={18} className="shrink-0 text-primary" />
      <ListItemContent>
        <ListItemTitle className="text-primary">{fold.label}</ListItemTitle>
      </ListItemContent>
    </ListItem>
  );
}

/** Another member's wishlist, with "I'll get this" on each wish nobody has taken. */
function OtherWishlist({ name, rows, fold }: { name: string } & FoldedRows<OtherWishRow>) {
  return (
    <View className="gap-1.5">
      <GroupLabel className="mx-1">{name}&apos;s wishlist</GroupLabel>
      <ListGroup>
        {rows.map((w) => (
          <ListItem key={w.id} onPress={w.link?.open} accessibilityRole={w.link ? 'link' : undefined}>
            <ListItemContent>
              <ListItemTitle>{w.title}</ListItemTitle>
              {!!w.meta && (
                <ListItemMeta>
                  <Text numberOfLines={1} className="text-caption text-muted-foreground">
                    {w.meta}
                  </Text>
                </ListItemMeta>
              )}
            </ListItemContent>
            {w.taken ? (
              <Text className="shrink-0 text-xs text-muted-foreground">{w.taken}</Text>
            ) : (
              <Pressable onPress={w.take} accessibilityRole="button" hitSlop={4} className="min-h-9 shrink-0 justify-center rounded-full bg-muted px-3">
                <Text className="text-[12.5px] font-medium text-foreground">I&apos;ll get this</Text>
              </Pressable>
            )}
          </ListItem>
        ))}
        {showAllRow(fold)}
      </ListGroup>
      <Text className="px-1 text-[11px] text-muted-foreground">{name} won&apos;t see who is getting what.</Text>
    </View>
  );
}

// Meal plan: Recipes' "This week" tab on the phone. One row per night (Hearth
// §6 line item); tap a night to pick a recipe, Leftovers, Out or a few words,
// and who cooks, then add more dishes for the night (a main plus sides). Draft my week (Assistant on) asks the server to plan the
// empty nights around what goes off in Groceries and busy evenings in
// Calendar; the draft shows in place of the week until it is kept or
// dropped. Web twin: apps/web/src/app/recipes/meal-week.tsx. Shared logic:
// core's useMealWeek and meal-plan.ts.
import * as React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight, Sparkles } from '@homeup/ui/src/icons';
import {
  Avatar,
  Button,
  Card,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  Text,
  cn,
  PageHead,
  OfflineNote,
} from '@homeup/ui';
import {
  cookName,
  mealNightLabel,
  mealNightMeta,
  mealWeekName,
  mealWeekRangeLabel,
  type MealNight,
  type MemberProfiles,
  missingPreview,
  useMealWeekPage,
} from '@homeup/core';
import { PageScroll } from '@/components/page-scroll';
import { api } from '@/lib/api-client';
import { MealNightSheet } from './meal-night-sheet';

export function MealWeek({
  groupId,
  currentUserId,
  isOnline,
  memberProfiles,
  memberIds,
  tabs,
}: {
  groupId: string;
  currentUserId: string | null;
  isOnline: boolean;
  memberProfiles: MemberProfiles;
  memberIds: string[];
  /** The All recipes / This week switch, in the page's head. */
  tabs: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const page = useMealWeekPage({ groupId, currentUserId, memberProfiles, memberIds, api });
  const { week, today, weekStart, changeWeek, draft, draftCount, drafting, runDraft, groceriesLinked } = page;

  return (
    <PageScroll
      head={
        <PageHead
          title="Recipes"
          tabs={tabs}
          actionsBeside="lede"
          actions={
            <View className="flex-row items-center">
              <Pressable onPress={() => changeWeek(-7)} accessibilityRole="button" accessibilityLabel="Previous week" className="h-11 w-11 items-center justify-center">
                <ChevronLeft size={18} className="text-muted-foreground" />
              </Pressable>
              <Pressable onPress={() => changeWeek(7)} accessibilityRole="button" accessibilityLabel="Next week" className="h-11 w-11 items-center justify-center">
                <ChevronRight size={18} className="text-muted-foreground" />
              </Pressable>
            </View>
          }
          {...(draft
            ? { value: draftCount, label: draftCount === 1 ? 'dinner drafted' : 'dinners drafted', caption: 'Keep it, or swap any night' }
            : {
                value: `${week.plannedCount} of 7`,
                label: 'dinners planned',
                caption: mealWeekRangeLabel(weekStart),
                meter: { done: week.plannedCount, total: 7 },
              })}
        />
      }
      contentContainerStyle={{ gap: 16, paddingBottom: insets.bottom + 96 }}
    >
      <Text className="-mt-2 text-caption text-muted-foreground">{mealWeekName(weekStart, today)}</Text>

      {page.canDraft && (
        <Button variant="outline" onPress={() => void runDraft()} disabled={drafting || !isOnline} className="self-start" accessibilityLabel="Draft my week">
          {drafting ? <ActivityIndicator size="small" /> : <Sparkles size={14} className="text-foreground" />}
          <Text className="text-sm font-medium text-foreground">{drafting ? 'Drafting your week' : 'Draft my week'}</Text>
        </Button>
      )}

      {(page.canDraft || draft) && <OfflineNote about="control" />}

      {draft ? (
        <>
          <ListGroup>
            {draft.map((n) => (
              <ListItem key={n.date} className="items-center" onPress={() => page.openNight(n.date)} accessibilityLabel={`${n.title ?? 'Nothing drafted'}, swap`}>
                <NightDate date={n.date} today={n.date === today} />
                <ListItemContent>
                  <ListItemTitle className={cn(!n.title && 'text-muted-foreground')}>
                    {n.title ?? 'Nothing drafted'}
                  </ListItemTitle>
                  <Meta parts={n.meta} />
                </ListItemContent>
                <ListItemTrailing>
                  <Text className="text-sm font-medium text-primary">Swap</Text>
                </ListItemTrailing>
              </ListItem>
            ))}
          </ListGroup>
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-1">
              <Button variant="ghost" onPress={page.dropDraft}>
                <Text className="text-sm font-medium text-foreground">Drop</Text>
              </Button>
              <Button variant="ghost" onPress={() => void runDraft()} disabled={drafting || !isOnline}>
                <Text className="text-sm font-medium text-foreground">Redo</Text>
              </Button>
            </View>
            <Button onPress={page.keepDraft} disabled={draftCount === 0}>
              <Text className="text-sm font-medium text-primary-foreground">Keep this week</Text>
            </Button>
          </View>
          {groceriesLinked && <Text className="px-1 text-caption text-muted-foreground">Keeping it adds the missing ingredients to Groceries.</Text>}
        </>
      ) : (
        <>
          <ListGroup>
            {week.nights.map((night) => (
              <NightRow
                key={night.date}
                night={night}
                cook={cookName(night.cookUserId, memberProfiles)}
                memberProfiles={memberProfiles}
                onOpen={() => page.openNight(night.date)}
              />
            ))}
          </ListGroup>

          {week.shopping && week.shopping.missing.length > 0 && (
            <Card className="gap-1 rounded-3xl px-4">
              <Text className="text-sm font-medium text-foreground">
                <Text style={{ fontVariant: ['tabular-nums'] }}>{week.shopping.missing.length}</Text>{' '}
                {week.shopping.missing.length === 1 ? 'ingredient missing' : 'ingredients missing'}
              </Text>
              <Text className="text-caption text-muted-foreground">
                {week.shopping.onList > 0 ? `${week.shopping.onList} already on the list · ` : ''}
                {missingPreview(week.shopping.missing.map((m) => m.key))}
              </Text>
              <Button className="mt-2" onPress={page.addMissing}>
                <Text className="text-sm font-medium text-primary-foreground">Add {week.shopping.missing.length} to Groceries</Text>
              </Button>
            </Card>
          )}
        </>
      )}

      <MealNightSheet {...page.nightSheet} />
    </PageScroll>
  );
}

/** A row's meta line; ListItemMeta puts the dots between the parts. */
function Meta({ parts }: { parts: string[] }) {
  if (parts.length === 0) return null;
  return (
    <ListItemMeta>
      {parts.map((p) => (
        <Text key={p} numberOfLines={1} className="text-caption text-muted-foreground">
          {p}
        </Text>
      ))}
    </ListItemMeta>
  );
}

/** The night's date block: weekday micro label over the day number, in an inset tile. */
function NightDate({ date, today }: { date: string; today: boolean }) {
  const { weekday, day } = mealNightLabel(date);
  return (
    <View className="h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[13px] bg-muted">
      <Text className={cn('text-[10px] font-semibold uppercase', today ? 'text-primary' : 'text-muted-foreground')}>{weekday}</Text>
      <Text className="text-base font-semibold text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
        {day}
      </Text>
    </View>
  );
}

function NightRow({
  night,
  cook,
  memberProfiles,
  onOpen,
}: {
  night: MealNight;
  cook: string | null;
  memberProfiles: MemberProfiles;
  onOpen: () => void;
}) {
  const meta = night.planned ? mealNightMeta(night, cook) : night.hint ? [night.hint] : [];
  return (
    <ListItem
      onPress={onOpen}
      className={cn('items-center', night.isPast && 'opacity-70')}
      accessibilityRole="button"
      accessibilityLabel={`${night.weekday} ${night.day}: ${night.title ?? 'pick a dinner'}`}
    >
      <NightDate date={night.date} today={night.isToday} />
      <ListItemContent>
        <ListItemTitle className={cn(!night.planned && 'text-muted-foreground')}>
          {night.title ?? 'Pick a dinner'}
        </ListItemTitle>
        <Meta parts={meta} />
      </ListItemContent>
      {night.cookUserId && (
        <ListItemTrailing>
          <Avatar userId={night.cookUserId} profiles={memberProfiles} size={24} />
        </ListItemTrailing>
      )}
    </ListItem>
  );
}

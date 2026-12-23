'use client';

// Meal plan: Recipes' "This week" tab. One row per night (Hearth §6 line
// item); tap a night to pick a recipe, Leftovers, Out or a few words, and who
// cooks, then add more dishes for the night (a main plus sides, a dessert). Draft my week (Assistant on) asks the server to plan the empty
// nights around what goes off in Groceries and busy evenings in Calendar;
// the draft shows in place of the week until it is kept or dropped. The
// missing-ingredients card adds what the week still needs to Groceries.
// Native twin: apps/mobile/src/features/recipes/meal-week.tsx. Shared logic:
// core's useMealWeek and meal-plan.ts.

import { useMemo, type ReactNode } from 'react';
import { OfflineNote } from '@/components/ui/offline-note';
import { ChevronLeft, ChevronRight, Loader2, Sparkles } from "@/components/ui/icons";
import {
  cookName,
  mealNightLabel,
  mealNightMeta,
  mealWeekName,
  mealWeekRangeLabel,
  type MealNight,
  missingPreview,
  type MemberProfiles,
  useMealWeekPage,
} from '@homeup/core';
import { PageHead } from '@/components/ui/page-head';
import { Button } from '@/components/ui/button';
import { ListGroup, ListItem, ListItemContent, ListItemMeta, ListItemTitle, ListItemTitleText, ListItemTrailing } from '@/components/ui/list-item';
import { AvatarBubble } from '@/app/home/hub-shared';
import { cn } from '@/lib/utils';
import { MealNightSheet } from './meal-night-sheet';
import { api } from "@/lib/api-client";

export function MealWeek({
  groupId,
  currentUserId,
  isOnline,
  memberProfiles,
  memberIds,
  above,
}: {
  groupId: string;
  currentUserId: string | null;
  isOnline: boolean;
  memberProfiles: MemberProfiles;
  memberIds: string[];
  /** The switch over the page's head. */
  above?: ReactNode;
}) {
  const page = useMealWeekPage({ groupId, currentUserId, memberProfiles, memberIds, api });
  const { week, today, weekStart, changeWeek, draft, draftCount, drafting, runDraft, groceriesLinked } = page;

  return (
    <div className="space-y-4">
      {/* H1: the week's lede. Week paging sits with it (H5). */}
      <PageHead
        above={above}
        value={draft ? draftCount : `${week.plannedCount} of 7`}
        label={draft ? (draftCount === 1 ? 'dinner drafted' : 'dinners drafted') : 'dinners planned'}
        caption={draft ? 'Keep it, or swap any night' : mealWeekRangeLabel(weekStart)}
        meter={draft ? undefined : { done: week.plannedCount, total: 7 }}
        actions={
          <>
            <button
              type="button"
              onClick={() => changeWeek(-7)}
              aria-label="Previous week"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[5.5rem] text-center text-sm font-medium text-foreground">{mealWeekName(weekStart, today)}</span>
            <button
              type="button"
              onClick={() => changeWeek(7)}
              aria-label="Next week"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        }
      />

      {page.canDraft && (
        <button
          type="button"
          onClick={() => void runDraft()}
          disabled={drafting || !isOnline}
          className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-border bg-muted px-3.5 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50"
        >
          {drafting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {drafting ? 'Drafting your week' : 'Draft my week'}
        </button>
      )}

      {(page.canDraft || draft) && <OfflineNote about="control" />}

      {draft ? (
        <>
          <ListGroup>
            {draft.map((n) => (
              <ListItem key={n.date} className="items-center">
                <NightDate date={n.date} today={n.date === today} />
                <ListItemContent>
                  <ListItemTitle className={cn(!n.title && 'text-muted-foreground')}>
                    <ListItemTitleText>{n.title ?? 'Nothing drafted'}</ListItemTitleText>
                  </ListItemTitle>
                  {n.meta.length > 0 && <ListItemMeta>{n.meta.join(' · ')}</ListItemMeta>}
                </ListItemContent>
                <ListItemTrailing>
                  <Button variant="ghost" size="sm" className="h-11 px-3" onClick={() => page.openNight(n.date)}>
                    Swap
                  </Button>
                </ListItemTrailing>
              </ListItem>
            ))}
          </ListGroup>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <Button variant="ghost" className="h-11" onClick={page.dropDraft}>
                Drop
              </Button>
              <Button variant="ghost" className="h-11" onClick={() => void runDraft()} disabled={drafting || !isOnline}>
                {drafting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Redo
              </Button>
            </div>
            <Button className="h-11 px-4" onClick={page.keepDraft} disabled={draftCount === 0}>
              Keep this week
            </Button>
          </div>
          {groceriesLinked && <p className="px-1 text-xs text-muted-foreground">Keeping it adds the missing ingredients to Groceries.</p>}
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
            <div className="rounded-3xl border border-border/60 bg-card p-4 shadow-[var(--card-shadow)]">
              <p className="text-sm font-medium text-foreground">
                <span className="tabular-nums">{week.shopping.missing.length}</span>{' '}
                {week.shopping.missing.length === 1 ? 'ingredient missing' : 'ingredients missing'}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {week.shopping.onList > 0 && (
                  <>
                    <span className="tabular-nums">{week.shopping.onList}</span> already on the list ·{' '}
                  </>
                )}
                {missingPreview(week.shopping.missing.map((m) => m.key))}
              </p>
              <Button className="mt-3 h-11 w-full" onClick={page.addMissing}>
                Add {week.shopping.missing.length} to Groceries
              </Button>
            </div>
          )}
        </>
      )}

      <MealNightSheet {...page.nightSheet} />
    </div>
  );
}

/** The night's date block: weekday micro label over the day number, in an inset tile. */
function NightDate({ date, today }: { date: string; today: boolean }) {
  const { weekday, day } = mealNightLabel(date);
  return (
    <span
      aria-hidden
      className={cn(
        'flex h-[42px] w-[42px] shrink-0 flex-col items-center justify-center rounded-[13px] bg-muted leading-none',
        today ? 'text-primary' : 'text-muted-foreground',
      )}
    >
      <span className="text-[10px] font-semibold uppercase tracking-[0.08em]">{weekday}</span>
      <span className="mt-0.5 text-base font-semibold tabular-nums text-foreground">{day}</span>
    </span>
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
  const meta = useMemo(() => {
    if (!night.planned) return night.hint;
    const parts = mealNightMeta(night, cook);
    return parts.length ? parts.join(' · ') : null;
  }, [night, cook]);
  return (
    <ListItem asChild className={cn('cursor-pointer items-center text-left hover:bg-muted/40', night.isPast && 'opacity-70')}>
      <button type="button" onClick={onOpen} aria-label={`${night.weekday} ${night.day}: ${night.title ?? 'pick a dinner'}`}>
        <NightDate date={night.date} today={night.isToday} />
        <ListItemContent>
          <ListItemTitle className={cn(!night.planned && 'text-muted-foreground')}>
            <ListItemTitleText>{night.title ?? 'Pick a dinner'}</ListItemTitleText>
          </ListItemTitle>
          {meta && <ListItemMeta>{meta}</ListItemMeta>}
        </ListItemContent>
        {night.cookUserId && (
          <ListItemTrailing>
            <AvatarBubble userId={night.cookUserId} profiles={memberProfiles} size={24} />
          </ListItemTrailing>
        )}
      </button>
    </ListItem>
  );
}

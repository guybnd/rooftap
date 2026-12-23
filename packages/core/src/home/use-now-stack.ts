'use client';

// Home's card stack and the today bar over it, on both apps: which items queue up, which one is on top,
// the bar's mark that follows it, and what each card says. The icons and the drawing stay with the app.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatTime12h } from '../date-utils';
import { feedDayLabel, heroItemOpenTarget, heroItemSectionId, pickNowQueue, todayProgress } from '../feed';
import { rowSourceLabel, type HeroItem } from '../hero';
import { completion } from '../modules/checklists/checklists';
import { TODAY_BAR_ALL_CLEAR, todayBarPickHoldMs, todayBarSegments, type TodayBarSegment } from '../today-bar';
import type { Checklist, ChecklistTaskItem } from '../types';
import type { NowCardPagerHandle } from '../ui-parts';
import { nowCardTiming } from './hero-modules';

const NOTHING: HeroItem[] = [];

/** `on`: the next up card is switched on. `now` is the minute clock, so a finished event leaves by itself. */
export function useNowStack({ items, today, now, on }: { items: HeroItem[]; today: string; now: Date; on: boolean }) {
  const progress = useMemo(() => todayProgress(items, now), [items, now]);
  const queue = useMemo(() => (on ? pickNowQueue(items, today, undefined, now) : NOTHING), [on, items, today, now]);
  const queueIds = useMemo(() => queue.map((i) => i.id), [queue]);
  const allClear = progress.left === 0;
  // A day with nothing left is one full segment.
  const segments = useMemo<TodayBarSegment[]>(() => (allClear ? [{ id: TODAY_BAR_ALL_CLEAR, state: 'done' }] : todayBarSegments(items, queueIds, now)), [allClear, items, queueIds, now]);

  /** Steers the stack from the bar. */
  const pager = useRef<NowCardPagerHandle>(null);
  const [top, setTop] = useState<{ id: string | null; index: number }>({ id: null, index: 0 });
  // A tapped segment shows as the card's at once; the card's own report takes over once it has paged there.
  const [picked, setPicked] = useState<string | null>(null);
  // The last mark's let-go timer: a newer move replaces it, so an old one never clears a newer pick.
  const letGo = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (letGo.current) clearTimeout(letGo.current);
    },
    [],
  );
  const onTop = useCallback((id: string | null, index: number, count: number) => {
    // While a finished card leaves, the stack reports no top card: the bar's mark stays on it until the next one lands, then slides (HOUP-916).
    setTop((was) => ({ id: id ?? (count > 0 ? was.id : null), index }));
    setPicked((p) => (p === id ? null : p));
  }, []);
  /** Brings an item's card on top. Returns the card the stack heads for, or null when it refuses the move. */
  const pick = (id: string): string | null => {
    const to = pager.current?.goTo(id) ?? null;
    if (!to) return null;
    // The mark sets off with the move, not when the card lands (HOUP-916). It lets go once the move would
    // have landed, in case the stack's own report never names it.
    setPicked(to);
    if (letGo.current) clearTimeout(letGo.current);
    letGo.current = setTimeout(() => setPicked((p) => (p === to ? null : p)), todayBarPickHoldMs(top.index, queueIds.indexOf(to)));
    return to;
  };

  return {
    progress,
    allClear,
    queue,
    pager,
    onTop,
    bar: { segments, currentId: allClear ? null : (picked ?? top.id), pickable: queueIds, onPick: pick },
  };
}

/** The dated checklists a card can open in place, and their items. */
export interface NowCardLists {
  byId: Record<string, Checklist>;
  itemsById: Record<string, ChecklistTaskItem[]>;
}

/** What an item's card says. `lists` is null while checklists on to-dos are off. */
export function nowCardWords(item: HeroItem, now: Date, lists: NowCardLists | null) {
  const { countdown, dueSoon, eyebrow } = nowCardTiming(item, now);
  const sectionId = heroItemSectionId(item);
  const linkedId = item.checklistHref ? item.task?.linked_checklist_id : null;
  const checklist = (linkedId && lists?.byId[linkedId]) || null;
  const checklistItems = checklist ? (lists?.itemsById[checklist.id] ?? []) : [];
  return {
    id: item.id,
    sectionId,
    /** A viewing and a loose reminder have a glyph of their own; anything else wears its section's. */
    glyph: item.type === 'appointment' ? ('viewing' as const) : sectionId === 'household' && item.type === 'reminder' ? ('reminder' as const) : ('section' as const),
    eyebrow: eyebrow.text,
    eyebrowTone: eyebrow.tone,
    title: item.title,
    /** A timed item's time and coarse countdown; an overdue one's time is a past day's, so it says none. */
    time: item.dueTime && !item.overdue ? { text: `${formatTime12h(item.dueTime)}${countdown && countdown !== 'now' ? ` · ${countdown}` : ''}`, soon: dueSoon } : null,
    source: rowSourceLabel(item),
    checklist,
    checklistItems,
    progress: checklist ? completion(checklistItems) : null,
    opens: !!heroItemOpenTarget(item),
  };
}

/** The empty day's card: the next thing coming, with its day and nothing to finish. */
export function nextUpCard<Card extends object>(card: Card, item: HeroItem, today: string) {
  return {
    ...card,
    id: `next:${item.id}`,
    eyebrow: 'Next up',
    eyebrowTone: 'muted' as const,
    onComplete: undefined,
    footer: undefined,
    meta: feedDayLabel(item.dueDate ?? today, today),
  };
}

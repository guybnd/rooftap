'use client';

// The Occasions page, on web and phone: its panels, the occasion in focus with
// its gift ideas, every occasion, the wishlists, and the four sheets they
// open. Each app keeps its layout and its own sheets.

import { useCallback, useMemo } from 'react';
import { pageReady } from '../../data/page-ready';
import { useSheetValue } from '../../hooks/use-sheet-value';
import type { MemberProfiles } from '../../household-people';
import { formatMoney } from '../../money-format';
import { useModules } from '../../modules-store';
import type { RowMenu } from '../../row-actions';
import type { ScreenPanelsPrefs } from '../../screen-panels';
import { useSavedScreenPanels } from '../../use-screen-panels';
import { memberFirstName, occasionSubtitle, occasionTitle, occasionWhenLabel, personName, takenBy, type GiftIdea, type Occasion } from './occasions';
import { OCCASIONS_PANELS, occasionPeople, occasionsKpis, occasionsRibbon } from './occasions-dashboard';
import {
  giftIdeaRowMenu,
  ideaRowMeta,
  occasionFocusView,
  OCCASIONS_PREVIEW,
  pastGiftsLine,
  wishMeta,
  wishTakenLabel,
} from './occasions-view';
import { useOccasions } from './use-occasions';
import { confirmRemoveIdea, setIdeaStatus, useListPreviews, useOccasionsScreen } from './use-occasions-view';

export interface OccasionsPageInput {
  group: { id: string } | null | undefined;
  currentUserId: string | null;
  memberProfiles: MemberProfiles;
  userSettings: { screen_panels?: ScreenPanelsPrefs | null } | null | undefined;
  /** The household and settings are still on their way. */
  loading: boolean;
  /** How long a sheet takes to slide away. 0 where sheets close at once. */
  exitMs?: number;
  /** Opens a shop's page outside the app. */
  openUrl: (url: string) => void;
  /** Brings the list of occasions into view. */
  showList: () => void;
}

/** A list that shows its first rows, with "Show 3 more" under them. */
export interface FoldedRows<T> {
  rows: T[];
  /** The fold row; null when the list is short enough to show whole. */
  fold: { label: string; open: boolean; toggle: () => void } | null;
}

export interface GiftIdeaRow {
  id: string;
  title: string;
  meta: string;
  open: () => void;
  edit: () => void;
  menu: () => RowMenu;
}

export interface OccasionRow {
  id: string;
  title: string;
  subtitle: string;
  when: string;
  current: boolean;
  pick: () => void;
}

export interface OwnWishRow {
  id: string;
  title: string;
  notes: string | null;
  price: string | null;
  open: () => void;
}

export interface OtherWishRow {
  id: string;
  title: string;
  meta: string | null;
  /** Opens the shop's page; null when the wish has no link. */
  link: { url: string; open: () => void } | null;
  /** "You're getting this"; null while nobody has taken it. */
  taken: string | null;
  take: () => void;
}

/** The occasion in focus. On your own day (`own`) only a note shows. */
export interface OccasionFocus {
  own: boolean;
  heading: string;
  title: string;
  line: string;
  budget: string | null;
  edit: () => void;
  addIdea: () => void;
  ideas: FoldedRows<GiftIdeaRow>;
  past: { key: string; label: string; line: string; spent: string | null; open: boolean; toggle: () => void; ideas: GiftIdeaRow[] }[];
}

export function useOccasionsPage({ group, currentUserId, memberProfiles, userSettings, loading, exitMs, openUrl, showList }: OccasionsPageInput) {
  const modules = useModules();
  const costs = modules.feature('occasions.costs');
  const shopper = modules.feature('occasions.shopper');
  const features = useMemo(() => ({ costs, shopper }), [costs, shopper]);
  const { panels, sheet: panelsSheet, choose: choosePanels } = useSavedScreenPanels('occasions', OCCASIONS_PANELS, userSettings?.screen_panels);
  const api = useOccasions(group?.id, currentUserId, features);
  const { today, focus, setFocusId, mine, othersLists, lede, empty } = useOccasionsScreen(api, currentUserId);
  const { occasions, ideas, wishlist, occasionById } = api;

  const kpis = useMemo(() => occasionsKpis({ occasions, ideas, wishlist, me: currentUserId, today }), [occasions, ideas, wishlist, currentUserId, today]);
  const ribbon = useMemo(() => occasionsRibbon(occasions, today), [occasions, today]);
  const people = useMemo(
    () => occasionPeople({ occasions, ideas, wishlist, me: currentUserId, profiles: memberProfiles, today }),
    [occasions, ideas, wishlist, currentUserId, memberProfiles, today],
  );

  const occasionSheet = useSheetValue<{ id: string | null }>({ exitMs });
  const ideaCard = useSheetValue<{ id: string }>({ exitMs });
  const ideaSheet = useSheetValue<{ id: string | null; occasionId: string | null }>({ exitMs });
  const wishSheet = useSheetValue<{ id: string | null }>({ exitMs });
  const { hide: hideCard } = ideaCard;
  const closeCard = useCallback(() => hideCard(), [hideCard]);

  const previews = useListPreviews();
  const folded = <T, Row>(key: string, list: readonly T[], limit: number, row: (item: T) => Row): FoldedRows<Row> => {
    const { shown, more, open, foldable } = previews.rows(key, list, limit);
    return { rows: shown.map(row), fold: foldable ? { label: open ? 'Show less' : `Show ${more} more`, open, toggle: () => previews.toggle(key) } : null };
  };

  const editIdea = (idea: GiftIdea) => ideaSheet.show({ id: idea.id, occasionId: idea.occasion_id });
  const focusBlock = (occasion: Occasion, me: string): OccasionFocus => {
    const view = occasionFocusView(occasion, ideas, me, memberProfiles, today);
    const ideaRow = (idea: GiftIdea): GiftIdeaRow => {
      const open = () => ideaCard.show({ id: idea.id });
      const edit = () => editIdea(idea);
      return {
        id: idea.id,
        title: idea.title,
        meta: ideaRowMeta(idea, occasion, memberProfiles, view.allKept),
        open,
        edit,
        menu: () =>
          giftIdeaRowMenu(idea, {
            onOpen: open,
            onOpenLink: openUrl,
            onStatus: (status) => setIdeaStatus(api, idea, status),
            onEdit: edit,
            onRemove: () => void confirmRemoveIdea(api, idea),
          }),
      };
    };
    return {
      own: view.own,
      heading: view.heading,
      title: view.title,
      line: view.line,
      budget: view.budget,
      edit: () => occasionSheet.show({ id: occasion.id }),
      addIdea: () => ideaSheet.show({ id: null, occasionId: occasion.id }),
      ideas: folded(`ideas:${occasion.id}`, view.ideas, OCCASIONS_PREVIEW.ideas, ideaRow),
      past: view.past.map((year) => {
        const key = `past:${occasion.id}:${year.day}`;
        const open = previews.isOpen(key);
        return {
          key,
          label: year.label,
          line: pastGiftsLine(year),
          spent: year.spentCents > 0 ? formatMoney(year.spentCents) : null,
          open,
          toggle: () => previews.toggle(key),
          ideas: open ? year.ideas.map(ideaRow) : [],
        };
      }),
    };
  };

  return {
    ready: !loading && pageReady(api.loaded, occasions),
    api,
    features,
    lede,
    empty,
    /** The panels this person shows, in their order. */
    panels: panels.arranged.filter((p) => p.shown),
    panelsSheet,
    choosePanels,
    kpis,
    ribbon,
    people,
    /** Whose day it is, else the day's own name. */
    nameOf: (o: Occasion) => personName({ userId: o.person_id, name: o.person_name }, memberProfiles) ?? o.title,
    /** Puts an occasion in focus and brings the list into view. */
    openOccasion: (id: string) => {
      setFocusId(id);
      showList();
    },
    addOccasion: () => occasionSheet.show({ id: null }),
    focus: focus && currentUserId ? focusBlock(focus, currentUserId) : null,
    occasions: folded('occasions', occasions, OCCASIONS_PREVIEW.occasions, (o): OccasionRow => ({
      id: o.id,
      title: occasionTitle(o, currentUserId),
      subtitle: occasionSubtitle(o, ideas, currentUserId, memberProfiles, today),
      when: occasionWhenLabel(o, today),
      current: focus?.id === o.id,
      pick: () => setFocusId(o.id),
    })),
    mine: {
      ...folded('mine', mine, OCCASIONS_PREVIEW.wishes, (w): OwnWishRow => ({
        id: w.id,
        title: w.title,
        notes: w.notes || null,
        price: w.price_cents ? formatMoney(w.price_cents) : null,
        open: () => wishSheet.show({ id: w.id }),
      })),
      addLabel: mine.length ? 'Add to your wishlist' : 'Start your wishlist',
      add: () => wishSheet.show({ id: null }),
    },
    others: othersLists.map(([userId, items]) => ({
      userId,
      name: memberFirstName(userId, memberProfiles),
      ...folded(`wishes:${userId}`, items, OCCASIONS_PREVIEW.wishes, (w): OtherWishRow => {
        const taken = takenBy(w, ideas);
        return {
          id: w.id,
          title: w.title,
          meta: wishMeta(w) || null,
          link: w.url ? { url: w.url, open: () => openUrl(w.url!) } : null,
          taken: taken ? wishTakenLabel(taken, currentUserId, memberProfiles) : null,
          take: () => void api.takeWish(w),
        };
      }),
    })),

    // Each sheet's row, read live, so it follows a change made elsewhere.
    occasionSheet: {
      shown: !!occasionSheet.value,
      open: occasionSheet.open,
      key: occasionSheet.key,
      close: () => occasionSheet.hide(),
      occasion: occasionSheet.value?.id ? occasionById.get(occasionSheet.value.id) : undefined,
      onSaved: (o: Occasion) => setFocusId(o.id),
      calendar: modules.feature('calendar.occasions') && modules.server('occasions.calendar'),
    },
    ideaCard: {
      shown: ideaCard.value,
      open: ideaCard.open,
      key: ideaCard.key,
      close: closeCard,
      editAll: (idea: GiftIdea) => {
        closeCard();
        editIdea(idea);
      },
    },
    ideaSheet: {
      shown: !!ideaSheet.value,
      open: ideaSheet.open,
      key: ideaSheet.key,
      close: () => ideaSheet.hide(),
      idea: ideaSheet.value?.id ? ideas.find((i) => i.id === ideaSheet.value!.id) : undefined,
      occasion: (ideaSheet.value?.occasionId && occasionById.get(ideaSheet.value.occasionId)) || null,
    },
    wishSheet: {
      shown: !!wishSheet.value,
      open: wishSheet.open,
      key: wishSheet.key,
      close: () => wishSheet.hide(),
      item: wishSheet.value?.id ? wishlist.find((w) => w.id === wishSheet.value!.id) : undefined,
    },
  };
}

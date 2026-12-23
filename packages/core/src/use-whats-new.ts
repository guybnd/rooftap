'use client';

// React glue for whats-new.ts, shared by the native sheet and the web dialog.
// Seen state is per device, behind getStoreEnvironment().keyValue
// (localStorage on web, sqlite on native), read in an effect so a web SSR
// pass and the first client paint agree (nothing open).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { getStoreEnvironment } from './data/store-environment';
import { setLaunchSheetOpen, useLaunchSheetBusy } from './launch-sheets';
import { todayISO, toISODate } from './date-utils';
import { authGateway } from './auth/gateway';
import { reportError } from './report';
import { useToday } from './hooks/use-today';
import { feel } from './feel';
import { useModulePicker, useModules } from './modules-store';
import { WHATS_NEW_ENTRIES, WHATS_NEW_RELEASES } from './whats-new.generated';
import {
  WHATS_NEW_SEEN_KEY,
  buildWhatsNewView,
  historyRows,
  initialOpenGroups,
  isEntryVisible,
  resolveSeen,
  serializeSeen,
  unseenEntries,
  whatsNewDayLabel,
  whatsNewGroupKey,
  type WhatsNewContext,
  type WhatsNewEntry,
  type WhatsNewPlatform,
  type WhatsNewView,
} from './whats-new';

function readSeen(): string | null {
  try {
    return getStoreEnvironment().keyValue.getItem(WHATS_NEW_SEEN_KEY);
  } catch {
    return null;
  }
}

function writeSeen(value: string): void {
  try {
    getStoreEnvironment().keyValue.setItem(WHATS_NEW_SEEN_KEY, value);
  } catch {
    // Storage unavailable: worst case the sheet shows again next launch.
  }
}

/** The local day this person's account was made, or null when it can't tell. */
async function readAccountDay(): Promise<string | null> {
  try {
    const { data } = await authGateway.getSession(getStoreEnvironment().supabase);
    const made = data.session?.user.created_at;
    return made ? toISODate(new Date(made)) : null;
  } catch (err) {
    reportError("What's new: reading the account failed", err);
    return null;
  }
}

function useContext(platform: WhatsNewPlatform, hidden: readonly string[] | null | undefined): WhatsNewContext {
  const modules = useModules();
  return useMemo(
    () => ({
      platform,
      enabled: modules.enabled,
      hidden,
      serverSupports: (id: string) => modules.server(id as Parameters<typeof modules.server>[0]),
    }),
    [platform, modules, hidden]
  );
}

export interface UseWhatsNew {
  /** Show the sheet now. */
  open: boolean;
  /** What it shows, frozen when it opened so a sync mid-read doesn't reshuffle it. */
  view: WhatsNewView | null;
  /** Mark everything in the view seen and close. */
  dismiss: () => void;
}

/**
 * The launch sheet's state. `ready` is the caller's "Home has painted, no
 * sign-in or first-run step or other sheet is up"; modules must also have
 * loaded, so an entry for a module that's off never flashes.
 */
export function useWhatsNew(input: {
  platform: WhatsNewPlatform;
  hidden?: readonly string[] | null;
  ready: boolean;
}): UseWhatsNew {
  const { known } = useModules();
  const ctx = useContext(input.platform, input.hidden);
  const [seen, setSeen] = useState<Set<string> | null>(null);
  const [view, setView] = useState<WhatsNewView | null>(null);
  const [done, setDone] = useState(false);
  // Another launch sheet (the notifications ask) is up: wait for it.
  const otherSheetUp = useLaunchSheetBusy();

  // Read once somebody is signed in and home: a device with no record starts from their account.
  useEffect(() => {
    if (!input.ready || seen) return;
    let live = true;
    const stored = readSeen();
    const start = (accountDay: string | null) => {
      if (!live) return;
      const { seen: initial, seeded } = resolveSeen(stored, WHATS_NEW_ENTRIES, todayISO(), accountDay);
      if (seeded) writeSeen(serializeSeen(initial, [], WHATS_NEW_ENTRIES));
      setSeen(initial);
    };
    if (stored) start(null);
    else void readAccountDay().then(start);
    return () => {
      live = false;
    };
  }, [input.ready, seen]);

  useEffect(() => {
    if (done || view || !seen || !known || !input.ready || otherSheetUp) return;
    const unseen = unseenEntries(WHATS_NEW_ENTRIES, seen, ctx, todayISO());
    if (unseen.length) setView(buildWhatsNewView(unseen, WHATS_NEW_RELEASES));
  }, [done, view, seen, known, input.ready, otherSheetUp, ctx]);

  const dismiss = useCallback(() => {
    setDone(true);
    if (!view || !seen) return;
    const ids = [...view.spotlights, ...view.groups.flatMap((g) => g.entries), ...view.fixes].map((e) => e.id);
    // Rows past the cap count as seen too: the sheet told you they exist.
    const shown = new Set(ids);
    const rest = unseenEntries(WHATS_NEW_ENTRIES, seen, ctx, todayISO()).filter((e) => !shown.has(e.id));
    writeSeen(serializeSeen(seen, [...ids, ...rest.map((e) => e.id)], WHATS_NEW_ENTRIES));
  }, [view, seen, ctx]);

  const isOpen = !!view && !done;
  useEffect(() => {
    setLaunchSheetOpen('whats-new', isOpen);
    return () => setLaunchSheetOpen('whats-new', false);
  }, [isOpen]);

  return { open: isOpen, view: done ? null : view, dismiss };
}

/** Every entry this person has the feature for, by release, for Settings' What's new list. */
export function useWhatsNewHistory(input: { platform: WhatsNewPlatform; hidden?: readonly string[] | null }): WhatsNewView {
  const ctx = useContext(input.platform, input.hidden);
  return useMemo(
    () =>
      buildWhatsNewView(
        WHATS_NEW_ENTRIES.filter((e) => isEntryVisible(e, ctx)),
        WHATS_NEW_RELEASES,
        { maxRows: Infinity, spotlights: false, foldFixes: false }
      ),
    [ctx]
  );
}

/** Lets Home paint (and the launch toasts settle) before the sheet rises. */
const SETTLE_MS = 900;

export interface WhatsNewSpotlight {
  entry: WhatsNewEntry;
  index: number;
  count: number;
  onNext: () => void;
  onSkip: () => void;
  /** Goes to what it is about; none when the entry has no link. */
  onTry?: () => void;
}

/**
 * The launch sheet on Home: when it may show, the big launches one page each,
 * then the list. Closing either marks the whole batch seen.
 */
export function useWhatsNewLaunch({
  platform,
  hidden,
  onHome,
  isOwner,
  pendingInvitations,
  go,
}: {
  platform: WhatsNewPlatform;
  hidden?: readonly string[] | null;
  /** Home is on screen and has its household. */
  onHome: boolean;
  isOwner: boolean;
  pendingInvitations: number;
  go: (href: string) => void;
}) {
  const picker = useModulePicker({ isOwner, pendingInvitations });
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!onHome || picker.open) return;
    const t = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(t);
  }, [onHome, picker.open]);

  const { open, view, dismiss } = useWhatsNew({ platform, hidden, ready: settled && onHome && !picker.open });
  const [page, setPage] = useState(0);
  const leave = (href: string) => {
    dismiss();
    go(href);
  };

  const entry = view?.spotlights[page];
  const hasList = !!view && (view.groups.length > 0 || view.fixes.length > 0);
  const spotlight: WhatsNewSpotlight | null =
    view && entry
      ? {
          entry,
          index: page,
          count: view.spotlights.length,
          onNext: () => {
            feel('select');
            if (page + 1 < view.spotlights.length || hasList) setPage((p) => p + 1);
            else dismiss();
          },
          onSkip: dismiss,
          onTry: entry.link ? () => leave(entry.link as string) : undefined,
        }
      : null;
  return { open, view, dismiss, spotlight, leave };
}

export interface WhatsNewGroupsProps {
  view: WhatsNewView;
  /** Opens an entry's link; rows have no link without it. */
  onOpen?: (link: string) => void;
  /** "14 more" row under the groups. */
  onMore?: () => void;
  /** Header every group, even a single one. */
  alwaysHeaders?: boolean;
  /** The history: only the newest release starts open, the rest fold to their header (rows aren't rendered while folded). */
  collapsible?: boolean;
}

/** The releases of a view, with their headers and which are open. */
export function useWhatsNewGroups({ view, alwaysHeaders, collapsible }: WhatsNewGroupsProps) {
  const today = useToday();
  const [openKeys, setOpenKeys] = useState(() => initialOpenGroups(view));
  const toggle = (key: string) =>
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return {
    headers: !!(alwaysHeaders || collapsible || view.showVersions),
    footer: view.moreCount > 0 || view.fixes.length > 0,
    groups: view.groups.map((g) => {
      const key = whatsNewGroupKey(g);
      return {
        key,
        label: `${g.version ?? 'Latest'} · ${whatsNewDayLabel(g.date, today)}`,
        open: !collapsible || openKeys.has(key),
        toggle: () => toggle(key),
        entries: g.entries,
      };
    }),
  };
}

/** An open release's rows. In the history (`cut`) it shows the newest few until "Show N more". */
export function useWhatsNewRelease(entries: readonly WhatsNewEntry[], cut: boolean) {
  const [showAll, setShowAll] = useState(!cut);
  return { ...historyRows(entries, showAll), showMore: () => setShowAll(true) };
}

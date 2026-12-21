// Hearth v2 (Pulse + Feed): Home leads with a Hero count ("3 of 7 left
// today") on the ground under the coral glow, then the Now card (the next
// thing to do, slide to finish), then the agenda as a feed grouped Earlier /
// Today / Tomorrow with section tiles, then Spaces (the section tiles).
// Finishing the day's last item shows the All clear moment once a day.
//
// HOUP-85: native Home hub — live data + the remaining hero modules HOUP-77
// deferred (weather/tips, all-clear streak, hero customize sheet, the
// expandable groceries widget). The screen's overall shape (hero lede +
// today list + 5-tile grid) is unchanged per the approved plan — only the
// data source and the header/tips/streak block are new.
//
// Store layer (HOUP-73/86) landed since HOUP-77 shipped, so every tile now
// reads its section's real Legend store instead of ./fixtures.ts (removed —
// see the ticket's completion comment). Global fuzzy search stays deferred
// (HOUP-117's own "KNOWN DEFERRAL"); Google Calendar pulled events stay
// deferred to HOUP-100 (native calendar sync, not yet built).
//
// HOUP-208 audit: deliberately NOT migrated to FlashList. This is a dashboard
// hub (hero card + controls + tile grid), not a homogeneous list — its one
// sub-list (the agenda, `visibleHeroItems`) is bounded to a single day/week/
// month view, never unbounded. The mount-time computation audit still
// applies here (see the `buildHeroItems`/`visibleHeroItems`/`heroGrouped`/
// `whosOnHookBuckets` useMemo wrapping below) since this is the first screen
// after cold boot.
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import * as React from 'react';
import { Linking, Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { useIsFocused, useRouter, type Href } from 'expo-router';
import {
  Settings2,
  Settings,
  Flame,
  CalendarClock,
  ChevronRight,
  ClipboardList,
  Bell,
  ExternalLink,
  LayoutGrid,
  ShoppingCart,
  Receipt,
  ShoppingBag,
  CloudRain,
  CloudSnow,
  Sun,
  Wind,
  Sunset,
  CalendarDays,
  MoreHorizontal,
  Plus,
  ListChecks,
  ListTodo,
  Wallet,
  type IconComponent,
} from '@homeup/ui/src/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Text,
  haptics,
  Card,
  HeroLede,
  POP_FACE,
  POP_LABEL_FACE,
  TodayBar,
  NowCardNav,
  type NowCardPagerHandle,
  useNowCardLink,
  PopSkyFold,
  LeadingTile,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  AllClearStamp,
  closeOpenPeelLine,
  Moment,
  NowCardPager,
  PulseTile,
  ScreenBackground,
  TaskChecklistPanel,
  toast,
  ActionMenu,
  AvatarStack,
  type ActionMenuAnchor,
  type NowCardPagerItem,
  usePopIconChip,
  useSketchBox,
  PopRowFrameContext,
  ArriveView,
  PopShrinkHeader,
  PopShrinkPart,
  PopRowLeave,
  popRowLeaveWaitMs,
  PopStickerRow,
  usePendingDone,
  usePendingAdd,
  setPopPageScroller,
  usePopLiftPlace,
  PopLiftRoom,
  usePopLiftPlaceCall,
  PopLiftSlot,
  PopEnterView,
  DropIn,
  useThemeMaterial,
  PeopleRow,
  PersonChip,
  WeatherPill,
  WeatherPillPlace,
  Avatar as UiAvatar,
  usePopInk,
  StillWhile,
} from '@homeup/ui';
import {
  HOME_LENS_META,
  filterHeroFeed,
  heroRangeCounts,
  isHeroFeedFiltered,
  openCount,
  type HomeLensKey,
  type HeroTypeFilter,
  buildHeroItems,
  completion,
  computeAllClearStreak,
  countdownDisplay,
  daysUntilLabel,
  formatMoney,
  goalTone,
  useCurrentCostMonth,
  buildDayRibbon,
  skyHeadline,
  MOTION_DURATIONS_MS,
  hiddenWithDisabledModules,
  useModules,
  useHomeAgenda,
  useStoreLoaded,
  homeSpaces,
  UpOverviewProvider,
  useEventSave,
  useStoreHelpers,
  type TaskSnooze,
  applyTaskCompletion,
  type HeroItem,
  type HeroRange,
  type HouseholdTask,
  type GroupEvent,
  hasVisibleReminders,
  upcomingWindowDays,
  ALL_CLEAR_MOMENT_STORAGE_KEY,
  earnedAllClear,
  feedRowWhen,
  rowSourceLabel,
  groupFeedItems,
  capHomeFeed,
  showMoreLabel,
  heroItemOpenTarget,
  heroItemSectionId,
  pickNowQueue,
  useMinuteClock,
  nowCardTiming,
  useHomeData,
  todayProgress,
  heroItemEnded,
  countPendingDone,
  notePendingDone,
  clearPendingDone,
  type TodayProgress,
  compareHeroItems,
  heroTips,
  isModuleShown,
  unassignedCount,
  upcomingBills,
  whosOnHookBuckets,
  BILLS_DUE_MAX_ROWS,
  type HeroTipGlyph,
  type TaskRepeatFields,
  GRAPHITE_COLORS,
  GRAPHITE_SKY_CHART,
  weatherWaiting,
} from '@homeup/core';
import Animated, { useAnimatedRef, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

/** A still 1 px mark at the top of Home's viewport (the folding header measures the page against it, HOUP-758). */
const PAGE_TOP_MARK = { position: 'absolute', top: 0, left: 0, width: 1, height: 1, opacity: 0 } as const;
import { hitPopPage } from '@/components/nav/pop-page-sweep';
import { useDataCache } from '@/lib/data-cache';
import { useOpenRoute } from '@/lib/tab-routes';
import { NoGroupScreen } from '@/components/no-group-screen';
import { createUndoToastPresenter } from '@/lib/undo-toast';
import { useTaskSnoozeUndo } from '@/features/tasks/use-task-snooze-undo';
import { useTaskPrivacy } from '@/features/tasks/use-task-privacy';
import { useWeather } from '@/features/home/use-weather';
import { DayRibbon, PopHeaderDate, PopSkyBand, SkyBlock, SkyNote, useSkyRibbonOpen } from '@/features/home/sky';
import { iconAndLabelForCode } from '@/features/home/weather-icons';
import { EventCardFooter } from '@/features/home/event-card-footer';
import { moduleRowTrailing } from '@/components/module-row-parts';
import { useHeroModuleConfig } from '@/features/home/use-hero-module-config';
import { HeroCustomizeSheet } from '@/features/home/hero-customize-sheet';
import { FeedControls, type FeedTypeOption } from '@/features/home/feed-heading';
import { CachedImage, DrawInSteps, DrawLater, NewCommentsCard, ScrollWindowContext, ShowMoreRow } from '@homeup/ui';
import { TonightMeal } from '@/features/home/tonight-meal';
import { FirstWeek } from '@/features/home/first-week';
import { HomeSpace, type HomeSpaceProps } from '@/features/home/home-spaces';
import { addDaysISO, POP_SKY_BAND, POP_TODAY_BAR, TODAY_BAR_ALL_CLEAR, todayBarPickHoldMs, nextUpAfter, POP_HOME_CHIP, homeChipBills, homeChipBudget, homeChipGroceries, todayBarSegments, feedDayLabel, feedLandingAfter, taskSnoozePatch, POP_DAY_LINE_IN, wasJustAdded, POP_CARD_LEAVE_MS, POP_DUE_FILL, POP_INK, VAPOR, feedRowTone, formatTime12h, homeFeedGates, localDateISO, memberColors } from '@homeup/core';
import { HeroTaskRow } from '@/features/tasks/task-row';
import { HouseholdTaskModal } from '@/features/tasks/household-task-modal';
import { TaskQuickAdd } from '@/features/tasks/task-quick-add';
import { CostModal } from '@/features/costs/cost-modal';
import { upBankApi } from '@/features/costs/up-bank-api';
import { EventModal } from '@/features/calendar/event-modal';
import { EventRowGestures } from '@/features/home/event-row-gestures';
import { useHomeHiddenEvents } from '@/lib/home-hidden-events';
import { randomUUID } from '@/lib/uuid';
import { sectionIconFor } from '@/lib/section-icons';
import { nativeStoreEnvironment } from '@/lib/legend/environment';
import { perfMark } from '@/lib/perf-log';
import { BootMark, markBoot } from '@/lib/boot-timeline';
import { displayLocale } from '@homeup/core';

// Startup timeline: Home's code and every module it imports has run (often early, lib/boot-warm.ts).
markBoot('homeCode');

// The people line's helpers (whosOnHookBuckets, unassignedCount) and the
// lede's countdown come from core's home/hero-modules.ts, shared with web.
type MemberProfiles = Record<string, { email: string; name: string | null; avatar: string | null }>;

function memberLabel(userId: string | null, profiles: MemberProfiles): string {
  if (!userId) return 'Unassigned';
  const profile = profiles[userId];
  // No names at all yet (the first fetch is still out): not a former member.
  if (!profile) return Object.keys(profiles).length ? 'Former member' : 'Member';
  return profile.name || profile.email || 'Member';
}

function PersonAvatar({ userId, profiles, size = 18 }: { userId: string | null; profiles: MemberProfiles; size?: number }) {
  // Pop (audit picks hometop and rowmarks A): the one avatar style rows use.
  // Graphite (soft stickers): the same shared avatar, drawn in the person's colour.
  const { pop, kit } = useThemeMaterial();
  if (pop || kit.sticker === 'soft') return <UiAvatar userId={userId} profiles={profiles} size={Math.max(size, 22)} />;
  const avatarUrl = userId ? profiles[userId]?.avatar ?? null : null;
  const label = memberLabel(userId, profiles);
  if (avatarUrl) {
    return <CachedImage uri={avatarUrl} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2 }} className="items-center justify-center bg-muted">
      <Text
        style={{ fontSize: size * 0.5, lineHeight: size * 0.5, includeFontPadding: false, textAlignVertical: 'center' }}
        className="font-medium uppercase text-muted-foreground"
      >
        {label.charAt(0)}
      </Text>
    </View>
  );
}

// Core heroTips picks the lines (first two that qualify); this maps each
// tip's glyph to its lucide-react-native icon.
const TIP_ICON: Record<HeroTipGlyph, IconComponent> = {
  rain: CloudRain,
  snow: CloudSnow,
  hot: Sun,
  cold: CloudSnow,
  uv: Sun,
  drying: Wind,
  sunset: Sunset,
};

// Hearth v2: the home-group shortcuts show one compact row of at most three (web summary-hero.tsx SHORTCUTS_CAP).
const SHORTCUTS_CAP = 3;

// ── HOUP-150: interactive Today hero (range/type/mine + day grouping) ──────
type TypeFilter = HeroTypeFilter;

// Hearth v2 (Feed): the feed's day header (core groupFeedItems/feedDayLabel)
// — mirrors web's FeedHeader. Earlier is the overdue pile, so it reads in
// the danger hue (status hue as text, H2).
// A day's header also carries a small + (web's FeedHeader twin): it opens
// the add menu for that day, anchored to the button.
function FeedHeader({
  groupKey,
  label,
  onAdd,
  landAfter,
  called = false,
  ids,
}: {
  groupKey: string;
  label: string;
  onAdd?: (anchor: ActionMenuAnchor) => void;
  /** Tomorrow: the row a carried row lands right under (its sorted place), or null for first. */
  landAfter?: (id: string) => string | null | undefined;
  /** Put up for a row carried here while the day had nothing on it: the line sticks on. */
  called?: boolean;
  /** The day's rows: a carried row among them shuts its room in the same draw. */
  ids?: readonly string[];
}) {
  const ref = React.useRef<View>(null);
  // Pop: a row lifted and sent to tomorrow is carried here and put down in its sorted place.
  // Tomorrow's rows are plain stickers (no fill of their own): a row carried here takes that look on the way.
  // Home stays mounted behind other tabs: its place is only offered while it is on screen.
  const focused = useIsFocused();
  const place = usePopLiftPlace(label === 'Tomorrow' && focused ? 'tomorrow' : null, FEED_HEADER_GAP, ROW_STICKER_GAP.gap, 'plain', landAfter);
  return (
    // A day's line is one of the page's stickers when the page is swept.
    <ArriveView>
    {/* The place is measured outside the line's pop-in: measured while it scaled in, a carried
        row was aimed too high and sat over the line's words (848l). */}
    <View ref={place} collapsable={false}>
    <PopEnterView enter={POP_DAY_LINE_IN} play={called}>
    <View className="flex-row items-center justify-between px-1 pt-1">
      <Text className={`text-micro-label uppercase ${groupKey === 'earlier' ? 'text-destructive' : 'text-muted-foreground'}`}>{label}</Text>
      {onAdd && (
        <Pressable
          ref={ref}
          accessibilityRole="button"
          accessibilityLabel={`Add to ${label}`}
          hitSlop={12}
          onPress={() => ref.current?.measureInWindow((x, y, width, height) => onAdd({ x, y, width, height }))}
          className="-my-1 h-7 w-7 items-center justify-center rounded-[9px] active:bg-card"
        >
          <Plus size={16} className="text-muted-foreground" />
        </Pressable>
      )}
    </View>
    </PopEnterView>
    </View>
    <PopLiftRoom name={label === 'Tomorrow' ? 'tomorrow' : null} ids={ids} />
    </ArriveView>
  );
}

/** The feed's groups with an empty one for `day` added in date order, when it has none (a day line put up for a carried row). */
function withCalledDay<T extends { key: string; label: string; items: unknown[] }>(groups: T[], day: string | null, label: string): T[] {
  if (!day || groups.some((g) => g.key === day)) return groups;
  const at = groups.findIndex((g) => g.key === 'none' || (g.key !== 'earlier' && g.key > day));
  const line = { key: day, label, items: [] } as unknown as T;
  return at < 0 ? [...groups, line] : [...groups.slice(0, at), line, ...groups.slice(at)];
}

// The day line's More button: the other kinds for that day (event,
// checklist, cost, a to-do with details), anchored to itself.
function DayMoreButton({ label, onOpen }: { label: string; onOpen: (anchor: ActionMenuAnchor) => void }) {
  const ref = React.useRef<View>(null);
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={`More to add to ${label}`}
      hitSlop={8}
      onPress={() => ref.current?.measureInWindow((x, y, width, height) => onOpen({ x, y, width, height }))}
      className="h-7 w-7 items-center justify-center rounded-[9px] active:bg-muted"
    >
      <MoreHorizontal size={16} className="text-muted-foreground" />
    </Pressable>
  );
}

/** Where a hub item opens on native: its task editor, a reminder's owner, or a viewing's listing. */
type OpenHeroItem = (item: HeroItem) => void;

// HOUP-172 (item 4): hairline dividers between rows without ListGroup's own
// border/rounding/shadow — the fused controls+list Card already owns the
// single H4 border for this surface, so a nested ListGroup here would read
// as a double border.
function DividedRows({ children }: { children: React.ReactNode }) {
  const items = React.Children.toArray(children);
  return (
    <>
      {items.map((child, index) => (
        <React.Fragment key={index}>
          {index > 0 && <View className="h-px bg-border" />}
          {child}
        </React.Fragment>
      ))}
    </>
  );
}

const HIDDEN = { display: 'none' } as const;
/** The screen column's `gap-4`: one rem, which is 14 px on the phone and 16 on web. */
const COLUMN_GAP = Platform.OS === 'web' ? 16 : 14;
const ROW_STICKER_GAP = { gap: 9 } as const;
/** The room between a day's line and its first row (`gap-1.5` at the phone's 14 px rem). */
const FEED_HEADER_GAP = 5.25;

/**
 * Pop, Home feed: one row as its own sticker (sketch useSketchBox rowSticker).
 * A due fill colours the card (overdue, today); the person it is for wears a
 * raised pill on the left edge, outlined in ink (Guy's picks H and K, Dec 6),
 * a block per person when several share it.
 * This only describes the sticker (outline, fill, drop, pill, side insets).
 * The row inside draws it: a row that swipes inside its sliding layer, so the
 * whole sticker slides as one piece, and a row that does not swipe in place
 * (ui PopRowFace). Either way the sticker sinks while its row is pressed.
 * Every row keeps the same left inset, pill or not, so the rows line up.
 */
/** Runs `fn` once the frame that is being drawn now is on screen. */
function afterNextFrame(fn: () => void) {
  requestAnimationFrame(() => setTimeout(fn, 0));
}

/**
 * Today's count with the items already finished on screen taken off (Pop: the
 * count rolls at the stamp's hit). Its own component, so a hit draws the
 * count again and not all of Home.
 */
function PendingProgress({ progress, openIds, children }: { progress: TodayProgress; openIds: readonly string[]; children: (now: TodayProgress) => React.ReactNode }) {
  const n = countPendingDone(openIds, usePendingDone());
  // A new to-do still flying out of the Add sheet counts when it lands.
  const coming = countPendingDone(openIds, usePendingAdd());
  return <>{children(n || coming ? { left: progress.left - n - coming, done: progress.done + n, total: progress.total - coming } : progress)}</>;
}

function RowSticker({ fill, bands, night, children }: { fill?: string | null; bands?: readonly string[]; night?: boolean; children: React.ReactNode }) {
  const box = useSketchBox({ rowSticker: true, rowFill: fill });
  const ink = night ? VAPOR.ink : POP_INK;
  // box.style is the sticker, or [sticker, night ink text vars]; the vars stay here.
  const parts = (Array.isArray(box.style) ? box.style : [box.style]) as StyleProp<ViewStyle>[];
  const sticker = parts[0] as ViewStyle | undefined;
  // Key on the colours, not the array: a new array each render would churn the frame.
  const bandKey = bands && bands.length > 0 ? bands.join(' ') : '';
  const band = React.useMemo(() => (bandKey ? bandKey.split(' ') : null), [bandKey]);
  const frame = React.useMemo(() => ({ left: 32, right: 16, band, ink, sticker }), [band, ink, sticker]);
  return (
    <View style={parts.slice(1)}>
      <PopRowFrameContext.Provider value={frame}>
        <box.Group>{children}</box.Group>
      </PopRowFrameContext.Provider>
    </View>
  );
}

// Home stays mounted behind other tabs, so Tomorrow is only offered as a place while Home is on screen.
// The focus read lives in this leaf: read in the body, it re-rendered all of Home on every tab
// switch to or away from it (Guy's Page switches numbers, Dec 20: 280 to 634 ms stalls).
function TomorrowCall({ on, call, takes }: { on: boolean; call: () => void; takes: (id: string) => boolean }) {
  const focused = useIsFocused();
  usePopLiftPlaceCall(on && focused ? 'tomorrow' : null, call, 'plain', takes);
  return null;
}

// The bank overview wraps Home so the Budget figures follow real payments and
// the Budget space can show the latest ones. Opening Home reads Up once.
export default function HomeSectionScreen() {
  // Startup timeline: the move to Home is done and its screen starts to build (the first call only counts).
  markBoot('homeBuild');
  const modules = useModules();
  return (
    <UpOverviewProvider api={upBankApi} enabled={modules.server('connectors.up-bank')} linking={modules.server('connectors.up-bank-links')}
      sharing={modules.server('connectors.up-bank-sharing')}
    >
      <HomeSectionBody />
    </UpOverviewProvider>
  );
}

/** Startup timeline (lib/boot-timeline.ts): Home drawn with the household, then its to-dos loaded. */
function HomeBootMarks({ tasks$ }: { tasks$: Parameters<typeof useStoreLoaded>[0] }) {
  const filled = useStoreLoaded(tasks$);
  return (
    <>
      <BootMark name="homeDrawn" />
      <BootMark name="homeFilled" when={filled} />
    </>
  );
}

function HomeSectionBody() {
  perfMark('home:render');
  const material = useThemeMaterial();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const openRoute = useOpenRoute();
  const { group, currentUserId, groupMembers, memberProfiles, userSettings, loading: cacheLoading } = useDataCache();
  const modules = useModules();

  // ── Live section stores ───────────────────────────────────────────────────
  // Home's section stores and what it derives from them (core useHomeData,
  // shared with web): tasks, events, viewings and scored listings, costs,
  // setup, groceries, the Shopper figure and the dated checklists.
  // GroceriesWidget and ShopperTile still read their own copies for their cards.
  const home = useHomeData(group?.id, modules.enabled);
  const {
    tasks,
    costItems: costItemsList,
    setupItems: setupItemsList,
    groceryToBuyCount,
    groceries: groceryRows,
    shopperShortcut,
    checklistsById,
    checklistItemsByChecklistId,
    checklistByTaskId,
    apartmentsWithScore,
  } = home;
  const tasks$ = home.stores.tasks$;
  const eventsList = home.events;
  // An event swiped off Home stays on the calendar (home-hidden-events.ts).
  const eventIds = React.useMemo(() => eventsList.map((e) => e.id), [eventsList]);
  const { hidden: hiddenEventIds, hide: hideEvent, unhide: unhideEvent } = useHomeHiddenEvents(eventIds);
  const homeEvents = React.useMemo(() => eventsList.filter((e) => !hiddenEventIds.has(e.id)), [eventsList, hiddenEventIds]);
  const appointmentsList = home.appointments;
  const apartmentsList = home.apartments;
  const { writeRow: writeCost } = useStoreHelpers(home.stores.costs$, currentUserId);

  const { writeRow, patchRow, softDeleteRow } = useStoreHelpers(tasks$, currentUserId);
  const snoozeWithUndo = useTaskSnoozeUndo(patchRow);
  const taskPrivacy = useTaskPrivacy(patchRow, currentUserId);

  // HOUP-245: delete-undo pill (no tick-off linger on this screen — the
  // agenda already keeps a task completed today visible until midnight, see
  // buildHeroItems' "keep visible only if completed today" gate in hero.ts,
  // so there's no immediate hide-on-complete for a grace window to cover).
  const patchRowRef = React.useRef(patchRow);
  patchRowRef.current = patchRow;
  const taskDeleteUndo = React.useMemo(
    () =>
      createUndoToastPresenter<HouseholdTask>({
        message: (count) => (count === 1 ? 'Task deleted' : `${count} tasks deleted`),
        restore: (task) => patchRowRef.current(task.id, { deleted: false }),
      }),
    []
  );

  // ── HOUP-150 (was HOUP-65/FLUX-65): hiddenSections contract — one read, one
  // section-id map, applied everywhere a section can appear on the hub. ──────
  // Modules (.docs/modules.md): a switched-off module counts as hidden here.
  const hidden = hiddenWithDisabledModules(userSettings?.hidden_sections, modules.enabled);
  // Home's own feed sources, each on its module feature and section (core homeFeedGates).
  const gates = homeFeedGates(hidden, modules);
  const householdVisible = gates.tasks;
  const searchVisible = apartmentsList.length > 0 && gates.search;
  const viewingsVisible = searchVisible && gates.viewings;
  const taskChecklistsVisible = gates.taskChecklists;
  const costsVisible = gates.costs;
  const documentsVisible = gates.documents;
  const careVisible = gates.care;
  const eventsVisible = gates.events;
  // Holding an event's row edits it here, Budget line and all (use-event-save.ts).
  const { linkedCostOf, saveEvent, deleteEvent } = useEventSave(eventsVisible ? group?.id : undefined, currentUserId, modules.feature('calendar.budget'));
  // Other modules' feed items (bin night): the Home agenda slot, each on its hub feature and section.
  const moduleAgenda = useHomeAgenda(group?.id, currentUserId, hidden);
  const [eventModalOpen, setEventModalOpen] = React.useState(false);
  const [editingEvent, setEditingEvent] = React.useState<GroupEvent | null>(null);
  const unhideEventRef = React.useRef(unhideEvent);
  unhideEventRef.current = unhideEvent;
  const eventHideUndo = React.useMemo(
    () =>
      createUndoToastPresenter<string>({
        message: (count) => (count === 1 ? 'Hidden from Home' : `${count} events hidden from Home`),
        restore: (id) => unhideEventRef.current(id),
      }),
    []
  );
  // 'hub.calendar-events' has nothing to gate here: mobile pulls no Google
  // events yet (HOUP-100), so tasks, bill and document reminders and viewings
  // are the agenda's only sources and with all of them off it goes too.
  const agendaVisible =
    householdVisible ||
    hasVisibleReminders(tasks, { costs: costsVisible, documents: documentsVisible, 'home-care': careVisible }) ||
    viewingsVisible ||
    eventsVisible;

  // HOUP-208 mount-time audit: this is the first screen after cold boot, so
  // its derived-computation cost matters most. `buildHeroItems` (called twice
  // below — once for the today-scoped agenda, once for the range-scoped hero
  // list) and the filter/sort/group chain that follows it used to re-run on
  // every render (every keystroke in quick-add, every range/filter toggle) —
  // wrapped in useMemo so they only recompute when their actual inputs change.
  // `now` stays a plain per-render `new Date()` for the live "current instant"
  // reads below (streak/tips/countdown; never a hook dependency). `todayISOStr`
  // is its own memo (computed once per mount) rather than derived from `now`
  // inline, so it's a stable string dependency the React Compiler can track —
  // deriving it from a fresh, non-memoized Date each render tripped
  // `react-hooks/preserve-manual-memoization` ("this dependency may be mutated
  // later"). Trade-off: "today" is fixed at mount instead of ticking over
  // exactly at midnight if this screen is left open continuously — accepted,
  // since any data change (tasks/appointments) or a re-navigation already
  // remounts/refreshes it.
  const now = new Date();
  const todayISOStr = React.useMemo(() => localDateISO(new Date()), []);
  const memberIds = React.useMemo(() => groupMembers.map((m) => m.user_id), [groupMembers]);

  // ── Weather + tips + streak (HOUP-85) ─────────────────────────────────────
  // Hoisted above the hero-item derivation (was below it on HOUP-208): HOUP-222
  // gates `next` on `heroConfig`, so the config read has to precede it.
  const { config: heroConfig, setModule, countdown, setCountdown, flushCountdown } = useHeroModuleConfig();
  // Modules: budget, bills, groceries, setup and the task-only modules need
  // their module (module-features.ts), whatever the person's config says.
  const heroOn = (key: string) => isModuleShown(key, heroConfig, modules.feature);
  const [customizeOpen, setCustomizeOpen] = React.useState(false);
  const { data: weather, error: weatherError } = useWeather(group?.home_lat ?? null, group?.home_lng ?? null);
  const streak = heroOn('streak') ? computeAllClearStreak(tasks, now) : 0;

  const todayItems = React.useMemo(
    () =>
      buildHeroItems({
        tasks,
        appointments: appointmentsList,
        apartments: apartmentsList,
        today: todayISOStr,
        householdVisible,
        searchVisible: viewingsVisible,
        groupEvents: homeEvents,
        groupEventsVisible: eventsVisible,
        viewerId: currentUserId,
        reminderOwnersVisible: { costs: costsVisible, documents: documentsVisible, 'home-care': careVisible },
        taskChecklistsVisible,
        checklistByTaskId,
        extraItems: moduleAgenda.items,
      }),
    [tasks, appointmentsList, apartmentsList, homeEvents, eventsVisible, currentUserId, todayISOStr, householdVisible, viewingsVisible, costsVisible, documentsVisible, careVisible, taskChecklistsVisible, checklistByTaskId, moduleAgenda.items]
  );

  const popTop = material.pop;
  // Graphite: the number head (kit.head 'number'): weather pill and gear in the top row, the label beside the number.
  const numberHead = material.kit.head === 'number';
  const todayLabel = now.toLocaleDateString(displayLocale(), { weekday: 'short', month: 'short', day: 'numeric' });

  // HOUP-222: web parity (apps/web/src/app/home/summary-hero.tsx) — count/
  // nextUp now gate the whisper/lede instead of always rendering.
  const countEnabled = heroOn('count');
  const nextUpEnabled = heroOn('nextUp');
  // Hearth v2 (Pulse): the Hero lede counts today ("3 of 7 left today",
  // gated on the count module) and the Now card pages through the next few
  // things to do (gated on the nextUp module), both from core feed.ts so web
  // agrees.
  // Ticks each minute: a finished event counts as done and leaves the Now
  // card while the screen stays open (core heroItemEnded).
  const clock = useMinuteClock();
  // Pop: a sticker on its way to the list asks the page to bring its landing place into view.
  const pageRef = React.useRef<KeyboardAwareScrollViewRef>(null);
  const pageTop = useAnimatedRef<View>();
  const pageAt = React.useRef({ view: 0, content: 0 });
  // The page's scroll on the UI thread: the Pop header folds with it.
  const pageScrollY = useSharedValue(0);
  // Every scroll event writes the offset, and so do the ends of a drag and a fling, so the
  // folding Pop header never keeps a stale offset when the last onScroll is dropped.
  const onPageScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      pageScrollY.value = e.contentOffset.y;
    },
    onEndDrag: (e) => {
      pageScrollY.value = e.contentOffset.y;
    },
    onMomentumEnd: (e) => {
      pageScrollY.value = e.contentOffset.y;
    },
  });
  React.useEffect(
    () =>
      setPopPageScroller((dy) => {
        const { view, content } = pageAt.current;
        const y = pageScrollY.value;
        const to = Math.max(0, Math.min(Math.max(0, content - view), y + dy));
        if (to !== y) pageRef.current?.scrollTo({ y: to, animated: true });
        return to - y;
      }),
    [pageScrollY]
  );
  const progress = React.useMemo(() => todayProgress(todayItems, clock), [todayItems, clock]);
  // The open ones, by id: the count takes off those already finished on screen (PendingProgress).
  const openTodayIds = React.useMemo(() => todayItems.filter((i) => !i.done && !heroItemEnded(i, clock)).map((i) => i.id), [todayItems, clock]);

  // Hearth v2 (day ribbon): the sky block beside the Hero and its hourly
  // ribbon (features/home/sky.tsx); open/closed is remembered per device.
  const [ribbonOpen, toggleRibbon] = useSkyRibbonOpen();
  const sky = heroOn('weather') ? weather : null;
  // The weather is on and has a place but has not loaded yet (it is fetched afresh on every start).
  const skyWaiting = weatherWaiting(heroOn('weather'), weather, !!weatherError, group?.home_lat, group?.home_lng);
  // The pill grows out of its waiting place only when that place was on screen (HOUP-764); a pill that is there from the start just arrives.
  const [skyGrow, setSkyGrow] = React.useState(false);
  // Only the number head draws the place; once the pill has mounted it has read `grow`, so the latch clears for a later mount.
  if (numberHead && skyWaiting && !sky && !skyGrow) setSkyGrow(true);
  React.useEffect(() => {
    if (sky && skyGrow) setSkyGrow(false);
  }, [sky, skyGrow]);
  const skyLine = sky ? skyHeadline(sky, now).text : '';
  // Weather on but nothing to show: say why instead of leaving the spot empty.
  const skyNote: 'noLocation' | 'unavailable' | null =
    !heroOn('weather') || weather
      ? null
      : group?.home_lat == null || group?.home_lng == null
        ? 'noLocation'
        : weatherError
          ? 'unavailable'
          : null;
  const ribbon = React.useMemo(
    () =>
      sky
        ? buildDayRibbon(
            sky,
            todayItems.filter((i) => i.dueTime && !i.done).map((i) => `${todayISOStr}T${i.dueTime}`),
          )
        : [],
    [sky, todayItems, todayISOStr],
  );
  const nowQueue = React.useMemo(
    () => (nextUpEnabled ? pickNowQueue(todayItems, todayISOStr, undefined, clock) : []),
    [nextUpEnabled, todayItems, todayISOStr, clock]
  );

  // Hearth v2 moment: finishing today's last open item shows All clear,
  // once a day (core earnedAllClear; the day it last showed is kept on device).
  const [allClearOpen, setAllClearOpen] = React.useState(false);
  const [allClearDelay, setAllClearDelay] = React.useState(0);
  const allClearTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (allClearTimer.current) clearTimeout(allClearTimer.current);
    },
    []
  );
  // `afterMs`: Pop's big card is still being stamped and peeling off when its
  // item is finished, so All clear waits until the card has left.
  // Read through a ref: the finish can come from a handler that was made on an earlier draw
  // (a memoised row or card), and that draw's list may still hold items finished since.
  const todayItemsNow = React.useRef(todayItems);
  todayItemsNow.current = todayItems;
  const maybeShowAllClear = (finishedId: string, afterMs = 0) => {
    let lastShown: string | null = null;
    try {
      lastShown = nativeStoreEnvironment.keyValue.getItem(ALL_CLEAR_MOMENT_STORAGE_KEY);
    } catch {
      // kv-store unavailable: the moment may show again today, which is harmless.
    }
    if (!earnedAllClear(todayItemsNow.current, finishedId, lastShown, todayISOStr, new Date())) return;
    try {
      nativeStoreEnvironment.keyValue.setItem(ALL_CLEAR_MOMENT_STORAGE_KEY, todayISOStr);
    } catch {
      // As above.
    }
    const show = () => {
      allClearTimer.current = null;
      setAllClearOpen(true);
      // The finish already landed pop(); the moment answers with the roll.
      haptics.celebrate();
    };
    // Pop opens its stamp at once and the stamp waits out the card on the UI clock (AllClearStamp delayMs).
    if (material.pop) {
      setAllClearDelay(afterMs);
      setAllClearOpen(true);
    } else if (afterMs > 0) allClearTimer.current = setTimeout(show, afterMs);
    else show();
  };

  // The first two tips that are on and qualify, in registry order (core heroTips).
  const tipChip = usePopIconChip();
  const popInk = usePopInk();
  const tips = heroTips(weather, now, heroOn).map((tip) => ({ ...tip, Icon: TIP_ICON[tip.glyph] }));
  // Pop (Guy's pick B): the weather and tips stand beside the count when there is something to put there.
  // Round 4 (HOUP-883): every Pop phone Home has the band row (it holds the gear even with no weather or tips).
  const popSide = popTop;

  // ── HOUP-150: interactive Today hero — range/type/mine controls and
  // gesture rows via the native TaskRow. Hearth v2 (heading menu): the
  // range is the feed's title and type/"Mine"/"Private" sit behind one filter
  // button (features/home/feed-heading.tsx); quick add went, the tab bar's
  // + already adds. ─────────────────────────────────────────────────────────
  // Opens on Upcoming (the user's look-ahead window), web parity.
  const [heroRange, setHeroRange] = React.useState<HeroRange>('upcoming');
  const [typeFilter, setTypeFilter] = React.useState<TypeFilter>('all');
  const [mineOnly, setMineOnly] = React.useState(false);
  const [privateOnly, setPrivateOnly] = React.useState(false);
  const [modalOpen, setModalOpen] = React.useState(false);
  // Add to a day (the + on a feed day header): a to-do, event, dated
  // checklist or cost, each opened already set to that day.
  const [addOn, setAddOn] = React.useState<{ anchor: ActionMenuAnchor; date: string } | null>(null);
  const [newTaskDue, setNewTaskDue] = React.useState<string | undefined>();
  const [newEventOn, setNewEventOn] = React.useState<string | undefined>();
  const [newCostOn, setNewCostOn] = React.useState<string | null>(null);
  // The + on a day heading opens a one-line to-do add under it (1B).
  const [quickDay, setQuickDay] = React.useState<string | null>(null);
  const addOnDayItems = (date: string) => [
    ...(householdVisible
      ? [{ key: 'todo', label: 'To-do with details', Icon: ListChecks, onPress: () => { setQuickDay(null); setEditingTask(undefined); setNewTaskDue(date); setModalOpen(true); } }]
      : []),
    ...(eventsVisible
      ? [{ key: 'event', label: 'Calendar event', Icon: CalendarDays, onPress: () => { setEditingEvent(null); setNewEventOn(date); setEventModalOpen(true); } }]
      : []),
    ...(gates.checklists
      ? [{ key: 'checklist', label: 'Checklist', Icon: ListTodo, onPress: () => router.push(`/checklists/new?date=${date}` as Href) }]
      : []),
    ...(costsVisible ? [{ key: 'cost', label: 'Cost', Icon: Wallet, onPress: () => setNewCostOn(date) }] : []),
  ];
  const [editingTask, setEditingTask] = React.useState<HouseholdTask | undefined>();
  // Hearth v2: the shortcut Home is filtered to (its Space, expanded; tap again for the dashboard).
  const [lensKey, setLens] = React.useState<HomeLensKey | null>(null);

  // The feed for any range: the current range's list, and the range sheet's counts.
  const heroItemsFor = React.useCallback(
    (range: HeroRange) =>
      buildHeroItems({
        tasks,
        appointments: appointmentsList,
        apartments: apartmentsList,
        today: todayISOStr,
        householdVisible,
        searchVisible: viewingsVisible,
        groupEvents: homeEvents,
        groupEventsVisible: eventsVisible,
        viewerId: currentUserId,
        reminderOwnersVisible: { costs: costsVisible, documents: documentsVisible, 'home-care': careVisible },
        taskChecklistsVisible,
        range,
        // The Upcoming range reaches the user's window (Settings, default 90 days).
        upcomingDays: upcomingWindowDays(userSettings),
        checklistByTaskId,
        extraItems: moduleAgenda.items,
      }),
    [tasks, appointmentsList, apartmentsList, homeEvents, eventsVisible, currentUserId, todayISOStr, householdVisible, viewingsVisible, costsVisible, documentsVisible, careVisible, taskChecklistsVisible, userSettings, checklistByTaskId, moduleAgenda.items]
  );
  const heroItems = React.useMemo(() => heroItemsFor(heroRange), [heroItemsFor, heroRange]);

  // Which type filters show (no Calendar: mobile pulls no Google events yet).
  // Modules: a filter that went away (say Tasks switched off) falls back to
  // All, where bill and document reminders still show.
  const typeTabShown: Record<TypeFilter, boolean> = {
    all: true,
    task: householdVisible,
    reminder: householdVisible,
    appointment: viewingsVisible,
    event: eventsVisible,
    calendar: false,
    // Other modules' items (bin night) show under All only.
    module: false,
  };
  const activeType: TypeFilter = typeTabShown[typeFilter] ? typeFilter : 'all';
  const typeOptions: FeedTypeOption[] = [
    { value: 'all', label: 'All', Icon: LayoutGrid },
    ...(typeTabShown.task
      ? ([
          { value: 'task', label: 'Tasks', Icon: ClipboardList },
          { value: 'reminder', label: 'Reminders', Icon: Bell },
        ] as FeedTypeOption[])
      : []),
    ...(typeTabShown.event ? ([{ value: 'event', label: 'Events', Icon: CalendarDays }] as FeedTypeOption[]) : []),
    ...(typeTabShown.appointment ? ([{ value: 'appointment', label: 'Viewings', Icon: CalendarClock }] as FeedTypeOption[]) : []),
  ];

  const feedFilter = React.useMemo(
    () => ({ type: activeType, mineOnly, privateOnly, userId: currentUserId }),
    [activeType, mineOnly, privateOnly, currentUserId]
  );
  const isHeroToday = heroRange === 'today';
  const visibleHeroItems = React.useMemo(
    () => filterHeroFeed(heroItems, feedFilter).sort((a, b) => compareHeroItems(a, b, isHeroToday)),
    [heroItems, feedFilter, isHeroToday]
  );
  const rangeCounts = React.useMemo(() => heroRangeCounts(heroItemsFor, feedFilter), [heroItemsFor, feedFilter]);
  const tomorrowISO = addDaysISO(todayISOStr, 1);
  // Pop (Guy's pick, Dec 8): a row carried to Tomorrow when nothing is on tomorrow puts the line up.
  const [tomorrowCalled, setTomorrowCalled] = React.useState(false);
  const tomorrowTakesRef = React.useRef<(id: string) => boolean>(() => true);
  const callTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => { if (callTimer.current) clearTimeout(callTimer.current); }, []);
  const callTomorrow = React.useCallback(() => {
    setTomorrowCalled(true);
    if (callTimer.current) clearTimeout(callTimer.current);
    // Its row shows up under it by then; if the move did not take, the empty line goes again.
    callTimer.current = setTimeout(() => setTomorrowCalled(false), 8000);
  }, []);
  const tomorrowTakes = React.useCallback((id: string) => tomorrowTakesRef.current(id), []);

  const allFeedGroups = React.useMemo(
    () => withCalledDay(groupFeedItems(visibleHeroItems, todayISOStr), tomorrowCalled ? tomorrowISO : null, feedDayLabel(tomorrowISO, todayISOStr)),
    [visibleHeroItems, todayISOStr, tomorrowCalled, tomorrowISO]
  );
  // HOUP-1025 (Guy, Dec 21): Upcoming shows its first rows, then "Show N more" (core capHomeFeed, the same rule
  // on the web). Overdue and today always show, Tomorrow is never cut through, and a row carried to Tomorrow or
  // just added keeps its day on screen, so it lands where you can see it.
  const [feedOpen, setFeedOpen] = React.useState(false);
  // A carry to Tomorrow pulls Tomorrow in for good (until another range), not only while its line is up.
  const [keepTomorrow, setKeepTomorrow] = React.useState(false);
  if (tomorrowCalled && !keepTomorrow) setKeepTomorrow(true);
  // Another range starts cut again (state reset during render, as React suggests over an effect).
  const [feedRange, setFeedRange] = React.useState(heroRange);
  if (feedRange !== heroRange) {
    setFeedRange(heroRange);
    setFeedOpen(false);
    setKeepTomorrow(false);
  }
  const cappedFeed = React.useMemo(
    () =>
      capHomeFeed(allFeedGroups, {
        today: todayISOStr,
        tomorrow: tomorrowISO,
        open: feedOpen,
        keepThrough: (g) =>
          (keepTomorrow && g.key === tomorrowISO) || g.key === quickDay || g.items.some((i) => i.task != null && wasJustAdded(i.task.id)),
      }),
    [allFeedGroups, todayISOStr, tomorrowISO, feedOpen, keepTomorrow, quickDay]
  );
  const feedGroups = cappedFeed.groups;

  // HOUP-172: people line (item 3) — today-scoped (independent of the range
  // picker), mirrors web's peopleLine in summary-hero.tsx.
  const { assigneeIds, countFor } = React.useMemo(
    () => whosOnHookBuckets(todayItems, currentUserId, memberProfiles),
    [todayItems, currentUserId, memberProfiles]
  );
  const showWhosOnHook = heroOn('whosOnHook') && assigneeIds.length > 0;
  const unassigned = React.useMemo(() => unassignedCount(todayItems), [todayItems]);
  const showUnassignedChip = heroOn('unassignedNudge') && unassigned > 0;

  const budgetCents = userSettings?.costs_budget_monthly ?? null;
  // The Budget shortcut reads like the Costs hero: paid so far out of the
  // goal, amber while the month is heading over, red once paid passes it
  // (core goalTone), never the month-end forecast as if already spent.
  const costMonth = useCurrentCostMonth(costItemsList);
  const setup = React.useMemo(
    () => ({ done: setupItemsList.filter((s) => s.status === 'installed').length, total: setupItemsList.length }),
    [setupItemsList]
  );

  const showBudgetPulseTile = heroOn('budgetPulse') && budgetCents != null;
  const budgetPulseTone = costMonth ? goalTone(costMonth, budgetCents, now) : 'neutral';

  // HOUP-172: pulse tiles (item 2) — same qualification rules as web's
  // billsDue/shoppingList/setupProgress modules (a module renders nothing,
  // not a zero-state tile, when it has nothing to say).
  const soonestBills = upcomingBills(costItemsList, now).slice(0, BILLS_DUE_MAX_ROWS);
  const nextBill = soonestBills[0] ?? null;
  const showBillsTile = heroOn('billsDue') && !!nextBill;
  const showGroceriesTile = heroOn('shoppingList') && groceryToBuyCount > 0;
  // Round 4 tiles A2 (HOUP-885): under Pop each lens chip says two lines (core home-chips).
  const billsChip = popSide ? homeChipBills(soonestBills, now) : null;
  const groceriesChip = popSide ? homeChipGroceries(groceryRows.filter((g) => g.status === 'needed').map((g) => g.name)) : null;
  const budgetChip = popSide && costMonth && budgetCents != null ? homeChipBudget(costMonth.paidCents, budgetCents) : null;
  const showShopperTile = heroOn('shopperWatch') && shopperShortcut != null;
  const showSetupTile = heroOn('setupProgress') && setup.total > 0 && setup.done < setup.total;
  const countdownDisplayValue = countdownDisplay(countdown, todayISOStr);
  const showCountdownTile = heroOn('countdown') && countdownDisplayValue !== null;

  // Hearth v2: shortcuts, in registry order, the first SHORTCUTS_CAP that have
  // something to say (an empty one doesn't take a slot).
  // Under Pop the row sits under the card: a plain tile (Shopper, Setup) fills its share's height like the chips.
  const shortcutClass = popSide ? 'flex-1 bg-card/70 px-3 py-2' : 'bg-card/70 px-3 py-2';
  type Shortcut = { key: string; node: React.ReactNode };
  // Budget, Bills and Groceries open their lens in place (tap again for
  // Today); setup and countdown keep their plain behaviour.
  const lensTap = (key: HomeLensKey) => ({
    onPress: () => {
      haptics.select();
      setLens((open) => (open === key ? null : key));
    },
    selected: lensKey === key,
  });
  const shortcutCandidates: (Shortcut | null)[] = [
    showBudgetPulseTile && budgetCents != null
      ? {
          key: 'budgetPulse',
          node: (
            <PulseTile
              {...lensTap('budgetPulse')}
              label="Budget"
              section="costs"
              tone={budgetPulseTone}
              chip="budgetPulse"
              Icon={popSide ? Wallet : undefined}
              sub={budgetChip?.sub}
              value={budgetChip ? budgetChip.value : 
                // Before the bank's payments are in no figure shows: one without them jumps once they land.
                costMonth ? (
                  <Text numberOfLines={1} className={`text-sm font-semibold tabular-nums ${budgetPulseTone === 'danger' ? 'text-destructive' : 'text-foreground'}`}>
                    {formatMoney(costMonth.paidCents)}
                  </Text>
                ) : (
                  <View className="my-0.5 h-3.5 w-14 rounded bg-muted" />
                )
              }
              meter={{ value: costMonth?.paidCents ?? 0, total: budgetCents }}
              accessibilityLabel={costMonth ? `Budget, ${formatMoney(costMonth.paidCents)} of ${formatMoney(budgetCents)} so far` : 'Budget, reading your bank payments'}
              className={shortcutClass}
            />
          ),
        }
      : null,
    showBillsTile && nextBill
      ? {
          key: 'billsDue',
          node: (
            <PulseTile
              {...lensTap('billsDue')}
              label="Bills"
              section="costs"
              chip="billsDue"
              Icon={popSide ? Receipt : undefined}
              sub={billsChip?.sub}
              valueEnd={billsChip?.valueEnd}
              value={billsChip ? billsChip.value : `${nextBill.discountEnding ? 'Discount ends ' : ''}${daysUntilLabel(nextBill.days)}${soonestBills.length > 1 ? ` · +${soonestBills.length - 1}` : ''}`}
              className={shortcutClass}
            />
          ),
        }
      : null,
    showGroceriesTile
      ? {
          key: 'shoppingList',
          node: (
            <PulseTile
              {...lensTap('shoppingList')}
              label="Groceries"
              section="groceries"
              Icon={ShoppingCart}
              chip="shoppingList"
              sub={groceriesChip?.sub}
              value={`${groceryToBuyCount} to buy`}
              className={shortcutClass}
            />
          ),
        }
      : null,
    showShopperTile && shopperShortcut
      ? {
          key: 'shopperWatch',
          node: (
            <PulseTile
              {...lensTap('shopperWatch')}
              label="Shopper"
              section="shopper"
              Icon={ShoppingBag}
              value={shopperShortcut}
              className={shortcutClass}
            />
          ),
        }
      : null,
    showSetupTile
      ? {
          key: 'setupProgress',
          node: (
            <PulseTile
              onPress={() => router.push('/setup')}
              label="Setup"
              section="setup"
              value={`${setup.done}/${setup.total}`}
              meter={{ value: setup.done, total: setup.total }}
              className={shortcutClass}
            />
          ),
        }
      : null,
    showCountdownTile && countdownDisplayValue
      ? {
          key: 'countdown',
          node: (
            <PulseTile label="Countdown" section="occasions" value={`${countdownDisplayValue.label} · ${countdownDisplayValue.when}`} className={shortcutClass} />
          ),
        }
      : null,
  ];
  const shortcuts = shortcutCandidates.filter((tile): tile is Shortcut => tile !== null).slice(0, SHORTCUTS_CAP);
  // A lens whose shortcut has gone (the list emptied, the module was
  // switched off) closes, so Home never sits filtered with no way back.
  const lens = lensKey != null && shortcuts.some((t) => t.key === lensKey) ? lensKey : null;
  // The tap rings its shortcut at once; swapping the dashboard for the
  // expanded Space (a long grocery list can be dozens of rows) renders as a
  // deferred pass so the tap never waits on it.
  const shownLens = React.useDeferredValue(lens);
  // Filtering hides the rest of the dashboard rather than unmounting it, so
  // turning the filter off doesn't rebuild the feed and every Space.
  const showIf = (on: boolean) => (on ? undefined : HIDDEN);

  const handleToggleComplete = (task: HouseholdTask, allClearAfterMs = 0) => {
    const write = () => {
      const { update, createNextOccurrence } = applyTaskCompletion(task, !task.done, { nextId: randomUUID() });
      patchRow(task.id, update);
      if (createNextOccurrence) writeRow(createNextOccurrence);
      if (!task.done) maybeShowAllClear(task.id, allClearAfterMs);
    };
    if (task.done) clearPendingDone(task.id);
    if (!material.pop || task.done) return write();
    // Pop: the count rolls and the row leaves at the stamp's hit. The screen is
    // told first and drawn, then the write follows, because the write can
    // hold the phone for a moment and would take the move with it.
    notePendingDone(task.id);
    // A peeled row's place is held while its stamp shows: the write waits until the row has left it.
    const wait = popRowLeaveWaitMs(task.id);
    if (wait > 0) setTimeout(write, wait);
    else afterNextFrame(write);
  };

  // The slide is deliberate, but a slip is still one tap from undone: the
  // toast un-ticks it (a spawned next occurrence stays, as a row undo does).
  const finishFromNowCard = (task: HouseholdTask) => {
    handleToggleComplete(task, material.pop ? POP_CARD_LEAVE_MS : 0);
    toast.message('Done', {
      duration: 4000,
      action: { label: 'Undo', onPress: () => handleToggleComplete({ ...task, done: true }) },
    });
  };

  // Another module's item (bin night): finishing it goes through its source, and Undo takes it back.
  const finishModuleItem = (item: HeroItem) => {
    if (item.done || !moduleAgenda.canComplete(item)) return;
    if (material.pop) {
      notePendingDone(item.id);
      afterNextFrame(() => moduleAgenda.complete(item));
    } else moduleAgenda.complete(item);
    // Another module's item can be the day's last one too.
    maybeShowAllClear(item.id, material.pop ? POP_CARD_LEAVE_MS : 0);
    toast.message(item.module?.doneLabel ?? 'Done', {
      duration: 4000,
      action: { label: 'Undo', onPress: () => { clearPendingDone(item.id); moduleAgenda.undo(item); } },
    });
  };

  const openHeroItem: OpenHeroItem = (item) => {
    if (item.task) {
      // Modules: a reminder shown while Tasks isn't opens its bill or
      // document screen, not the task editor (task-modules.ts).
      if (item.opensAt) {
        openRoute(item.opensAt);
        return;
      }
      setEditingTask(item.task);
      setModalOpen(true);
      return;
    }
    if (item.appointment) {
      router.push(`/apartment/${item.appointment.apartment_id}` as Href);
      return;
    }
    // Anything else with a screen of its own (another module's item opens its screen).
    const target = heroItemOpenTarget(item);
    if (target?.kind === 'route') openRoute(target.href);
  };

  // The Now card's tap path opens whatever the item is (core
  // heroItemOpenTarget): a dated checklist's to-do opens the checklist itself,
  // a reminder its owner screen, a task its editor, a viewing its listing.
  const openNowItem = (item: HeroItem) => {
    const target = heroItemOpenTarget(item);
    if (!target) return;
    if (target.kind === 'task') {
      setEditingTask(target.task);
      setModalOpen(true);
      return;
    }
    if (target.kind === 'external') {
      Linking.openURL(target.url);
      return;
    }
    openRoute(target.href);
  };

  const handleSnooze = (task: HouseholdTask, dur: TaskSnooze) => {
    snoozeWithUndo(task, dur);
  };

  // A private to-do moved to someone else becomes shared (private-todo.ts).
  const handleReassign = taskPrivacy.reassign;

  const handlePriorityChange = (task: HouseholdTask, priority: HouseholdTask['priority']) => {
    patchRow(task.id, { priority });
  };

  const handleRecurrenceChange = (task: HouseholdTask, repeat: TaskRepeatFields) => {
    patchRow(task.id, repeat);
  };

  const handleFieldChange = (task: HouseholdTask, field: 'title' | 'due_date' | 'notes', value: string) => {
    const payload: Partial<HouseholdTask> = {};
    if (field === 'title') {
      if (!value.trim()) return;
      payload.title = value.trim();
    } else if (field === 'due_date') {
      payload.due_date = value || null;
      if (task.template_key && task.offset_days != null) {
        payload.template_key = null;
        payload.offset_days = null;
      }
    } else if (field === 'notes') {
      payload.notes = value.trim() || null;
    }
    patchRow(task.id, payload);
  };

  const renderHeroRow = (item: HeroItem) => {
    if (item.task) {
      return (
        <DropIn key={item.id} id={item.task.id} when={wasJustAdded(item.task.id)}>
        <HeroTaskRow
          item={item}
          groupMembers={groupMembers}
          memberProfiles={memberProfiles}
          currentUserId={currentUserId}
          onToggleComplete={handleToggleComplete}
          onEdit={() => openHeroItem(item)}
          onDelete={(t) => { softDeleteRow(t.id); taskDeleteUndo.addAndShow(t); }}
          onSnooze={handleSnooze}
          onReassign={handleReassign}
          onTogglePrivate={taskPrivacy.togglePrivate}
          onPriorityChange={handlePriorityChange}
          onRecurrenceChange={handleRecurrenceChange}
          onFieldChange={handleFieldChange}
          checklistsById={taskChecklistsVisible ? checklistsById : undefined}
          checklistItemsByChecklistId={taskChecklistsVisible ? checklistItemsByChecklistId : undefined}
        />
        </DropIn>
      );
    }
    // Inert appointment row (no data source is 'calendar' yet — HOUP-164
    // brings pulled Google Calendar events into this same merge) — mirrors
    // web's HeroRow fallback (today-hero.tsx:487-531): tap/swipe/hold are all
    // no-ops for appointments; the trailing assignee avatar, "Open ›"
    // checklist link and Google Calendar external-link button are ported for
    // row-contract parity even though no appointment carries a checklistHref/
    // googleEvent yet on mobile — they light up the moment one does.
    const when = feedRowWhen(item, todayISOStr);
    const tileSection = heroItemSectionId(item);
    const row = (holdProgress?: number) => (
      <ListItem
        key={item.id}
        holdProgress={holdProgress}
        className="gap-3 py-2.5"
        onPress={heroItemOpenTarget(item) ? () => openHeroItem(item) : undefined}
      >
        <ListItemLeading className="mt-0">
          <LeadingTile sectionId={tileSection} Icon={item.type === 'appointment' ? CalendarClock : sectionIconFor(tileSection)} keyword={item.done ? null : item.title} />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle>{item.title}</ListItemTitle>
          <ListItemMeta>
            {when && (
              <Text
                className={when.kind === 'overdue' ? 'text-caption text-destructive' : 'font-mono text-caption text-muted-foreground'}
                style={when.kind === 'time' ? { fontVariant: ['tabular-nums'] } : undefined}
              >
                {when.kind === 'overdue' ? when.text : formatTime12h(when.time)}
              </Text>
            )}
            {rowSourceLabel(item) ? <Text className="text-caption text-muted-foreground">{rowSourceLabel(item)}</Text> : null}
            {item.module ? moduleRowTrailing(item.module.id, item.module.detail) : null}
          </ListItemMeta>
        </ListItemContent>
        <ListItemTrailing>
          {item.googleEvent?.html_link && (
            <Pressable
              onPress={() => Linking.openURL(item.googleEvent!.html_link!)}
              accessibilityRole="button"
              accessibilityLabel="Open in Google Calendar"
              hitSlop={8}
              className="items-center justify-center rounded-md border border-border bg-muted p-1.5"
            >
              <ExternalLink size={14} className="text-muted-foreground" />
            </Pressable>
          )}
          {item.checklistHref && (
            <Pressable
              onPress={() => router.push(item.checklistHref as Href)}
              accessibilityRole="button"
              className="flex-row items-center gap-0.5 rounded-md border border-border bg-muted px-2 py-1"
            >
              <Text className="text-xs font-medium text-foreground/80">Open</Text>
              <ChevronRight size={12} className="text-foreground/80" />
            </Pressable>
          )}
          {/* Nobody to show (an occasion, an unattributed event): no avatar, rather than a "U" for unknown. */}
          {item.assignees && item.assignees.length > 1 ? (
            <AvatarStack ids={item.assignees} profiles={memberProfiles} size={22} />
          ) : (
            item.assignedTo && <PersonAvatar userId={item.assignedTo} profiles={memberProfiles} size={22} />
          )}
        </ListItemTrailing>
      </ListItem>
    );
    // A household event: swipe right for directions, left to hide it from
    // Home, hold to edit it here (event-row-gestures.tsx).
    const event = item.groupEvent;
    if (event) {
      return (
        <EventRowGestures
          key={item.id}
          event={event}
          onEdit={() => {
            setEditingEvent(event);
            setEventModalOpen(true);
          }}
          onHide={() => {
            hideEvent(event.id);
            eventHideUndo.addAndShow(event.id);
          }}
        >
          {row}
        </EventRowGestures>
      );
    }
    // A row that does not swipe draws its sticker in place (Pop).
    return <PopStickerRow key={item.id}>{row()}</PopStickerRow>;
  };

  // Round 4 G (HOUP-884): the Now card's place, for the today bar and the Back / Next row. Hooks stay above the early returns.
  const pager = React.useRef<NowCardPagerHandle>(null);
  // The today bar's mark rides the stack (HOUP-932).
  const nowLink = useNowCardLink();
  const [cardTop, setCardTop] = React.useState<{ id: string | null; index: number; count: number }>({ id: null, index: 0, count: 0 });
  // A tapped segment shows as the card's at once; the card's own report takes over once it has paged there.
  const [pickedId, setPickedId] = React.useState<string | null>(null);
  // The last mark's let-go timer: a newer move replaces it, so an old one never clears a newer pick.
  const markTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCardTop = React.useCallback((id: string | null, index: number, count: number) => {
    // While a finished card leaves, the stack reports no top card: the bar's mark stays on it until the next one lands, then slides (HOUP-916).
    setCardTop((was) => ({ id: id ?? (count > 0 ? was.id : null), index, count }));
    setPickedId((picked) => (picked === id ? null : picked));
  }, []);
  if (cacheLoading) {
    return (
      <ScreenBackground className="items-center justify-center">
        <Text className="text-body text-muted-foreground">Loading…</Text>
      </ScreenBackground>
    );
  }
  if (!group) {
    return <NoGroupScreen />;
  }

  // Home's Spaces (core slots/home-spaces.ts) and what each one gets.
  const spaces = homeSpaces({ hidden, settingOn: heroOn, lens: shownLens });
  const spaceProps: Omit<HomeSpaceProps, 'expanded'> = {
    group,
    currentUserId,
    costItems: costItemsList,
    budgetCents,
    apartments: apartmentsWithScore,
    appointments: appointmentsList,
    now,
  };

  // One page per queued item. HOUP-172 (item 6): a coarse countdown on a
  // timed item, warning-tinted when due within the hour; only for today's
  // timed items (an overdue item's time is a past day's). A dated
  // checklist's to-do opens its list in place, with its own meter.
  const toNowCard = (item: HeroItem): NowCardPagerItem => {
    const { countdown, dueSoon, eyebrow } = nowCardTiming(item, now);
    const section = heroItemSectionId(item);
    const linkedId = taskChecklistsVisible && item.checklistHref ? item.task?.linked_checklist_id : null;
    const checklist = linkedId ? checklistsById[linkedId] : undefined;
    const checklistItems = checklist ? (checklistItemsByChecklistId[checklist.id] ?? []) : [];
    return {
      id: item.id,
      sectionId: section,
      Icon: item.type === 'appointment' ? CalendarClock : section === 'household' && item.type === 'reminder' ? Bell : sectionIconFor(section),
      eyebrow: eyebrow.text,
      eyebrowTone: eyebrow.tone,
      title: item.title,
      meta: (
        <>
          {item.dueTime && !item.overdue && (
            <Text className={`text-data-fragment ${dueSoon ? 'text-warning' : 'text-muted-foreground'}`} style={{ fontVariant: ['tabular-nums'] }}>
              {formatTime12h(item.dueTime)}
              {countdown && countdown !== 'now' ? ` · ${countdown}` : ''}
            </Text>
          )}
          {rowSourceLabel(item) ? <Text className="text-caption text-muted-foreground">{rowSourceLabel(item)}</Text> : null}
          {item.module ? moduleRowTrailing(item.module.id, item.module.detail) : null}
        </>
      ),
      progress: checklist ? completion(checklistItems) : null,
      body: checklist ? (
        <TaskChecklistPanel
          checklist={checklist}
          items={checklistItems}
          currentUserId={currentUserId}
          onOpenFull={() => openNowItem(item)}
        />
      ) : undefined,
      onOpen: heroItemOpenTarget(item) ? () => openNowItem(item) : undefined,
      onComplete: item.task && !item.task.done
        ? () => finishFromNowCard(item.task!)
        : item.module?.completable && !item.done
          ? () => finishModuleItem(item)
          : undefined,
      footer: item.task ? undefined : (
        <EventCardFooter item={item} onOpen={heroItemOpenTarget(item) ? () => openNowItem(item) : undefined} />
      ),
    };
  };
  const nowCards: NowCardPagerItem[] = nowQueue.map(toNowCard);
  // Round 4 G (HOUP-884): under Pop the today bar marks the card's item, and the card wears that segment's colour.
  const queueIds = nowQueue.map((i) => i.id);
  // The bar's mark sets off with a move the stack takes (a tap, Back or Next), not when the card lands (pick M1, HOUP-916).
  // It lets go once the move would have landed, in case the stack's own report never names it.
  const steerMark = (to: string | null | undefined) => {
    if (!to) return;
    setPickedId(to);
    if (markTimer.current) clearTimeout(markTimer.current);
    markTimer.current = setTimeout(() => setPickedId((picked) => (picked === to ? null : picked)), todayBarPickHoldMs(cardTop.index, queueIds.indexOf(to)));
  };
  const allClear = progress.left === 0;
  // A day with nothing left: one full segment (the mock's empty day).
  // Plain values, not hooks: this runs after the screen's early return for a missing household.
  const barSegments = allClear ? [{ id: TODAY_BAR_ALL_CLEAR, state: 'done' as const }] : todayBarSegments(todayItems, queueIds, clock);
  // The empty day's card: the next thing coming, on a white card with no slider.
  const nextUpItem = popSide && allClear && nextUpEnabled ? nextUpAfter(heroItemsFor('upcoming'), todayISOStr) : null;
  const nextUpCards: NowCardPagerItem[] = nextUpItem
    ? [{ ...toNowCard(nextUpItem), id: `next:${nextUpItem.id}`, eyebrow: 'Next up', eyebrowTone: 'muted', onComplete: undefined, footer: undefined, meta: feedDayLabel(nextUpItem.dueDate!, todayISOStr) }]
    : [];
  const popDark = material.scheme === 'dark';
  // At night the empty day's card keeps its own colour: a white card would be the brightest thing on a dark page.
  const cardFill = popSide ? (allClear ? (popDark ? undefined : POP_TODAY_BAR.emptyCard.day) : POP_TODAY_BAR.cardFill[popDark ? 'night' : 'day']) : undefined;
  const tomorrowIds = feedGroups.find((g) => g.key === tomorrowISO)?.items.map((i) => i.id);
  // Where a row carried to Tomorrow lands: its sorted place among tomorrow's rows.
  // Undefined: the row does not land under Tomorrow (not on this page, or it moves to a later day).
  const tomorrowDueOf = (id: string) => {
    const item = visibleHeroItems.find((i) => i.id === id);
    if (!item) return undefined;
    const dueDate = item.task ? taskSnoozePatch(item.task, '1d', todayISOStr).due_date ?? item.dueDate : tomorrowISO;
    return dueDate === tomorrowISO ? { item, dueDate } : undefined;
  };
  tomorrowTakesRef.current = (id: string) => !!tomorrowDueOf(id);
  const tomorrowLandAfter = (id: string) => {
    const due = tomorrowDueOf(id);
    if (!due) return undefined;
    const { item, dueDate } = due;
    const rows = feedGroups.find((g) => g.key === tomorrowISO)?.items ?? [];
    return feedLandingAfter(rows, { ...item, dueDate, overdue: false }, isHeroToday);
  };

  return (
    // Hearth v2: an open lens borrows its section's glow.
    <ScreenBackground sectionId={shownLens ? HOME_LENS_META[shownLens].sectionId : undefined}>
      <TomorrowCall on={material.pop && !isHeroToday} call={callTomorrow} takes={tomorrowTakes} />
      <HomeBootMarks tasks$={tasks$} />
      {/* The top of the page's viewport, still while the page scrolls: the folding header reads the real offset against it. */}
      <Animated.View ref={pageTop} pointerEvents="none" collapsable={false} style={PAGE_TOP_MARK} />
      <KeyboardAwareScrollView
        ref={pageRef}
        className="flex-1"
        contentContainerClassName="gap-4 p-4"
        contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 96 }}
        keyboardShouldPersistTaps="handled"
        // An open peel line is put away as soon as the page moves.
        onScrollBeginDrag={closeOpenPeelLine}
        // Where the page is, for a sticker that needs its landing place in view (setPopPageScroller).
        onScroll={onPageScroll}
        scrollEventThrottle={16}
        onLayout={(e) => { pageAt.current.view = e.nativeEvent.layout.height; }}
        onContentSizeChange={(_w, h) => { pageAt.current.content = h; }}
      >
        {/* HOUP-1023: the feed draws only the rows near the screen, and more as the page scrolls (ui useDrawInSteps). */}
        <ScrollWindowContext.Provider value={pageScrollY}>
        {/* H1: one lede. Hearth v2 (Pulse): the Hero count sits on the ground
            under the coral glow; no card around it. */}
        {/* Pop (round 2 "header", picked A): the big header folds into a slim bar as the page scrolls (ui pop-shrink-header). */}
        <PopShrinkHeader
          scrollY={pageScrollY}
          belowStatusPx={16}
          // Graphite's number head folds too (HOUP-760), onto the Graphite mock's bar.
          // Pop keeps its header with a lens open: the chips switch only the list under the card (HOUP-885).
          enabled={popSide || (numberHead && countEnabled && !shownLens)}
          band={popSide}
          onBarPress={() => pageRef.current?.scrollTo({ y: 0, animated: true })}
          pageTopRef={pageTop}
        >
        <View className="relative gap-3 px-1" pointerEvents="box-none">
          {/* HOUP-305: `gap-3` + shrink/truncate on the hint side, so a long
              location hint truncates instead of running into the date. */}
          {/* Pop (round 4 top A, HOUP-883): no date-only top row; the date sits under "to do today" and the gear beside the band. */}
          {!popSide && (
          <View className="flex-row items-center justify-between gap-3" pointerEvents="box-none">
            {/* Each part of the header is a sticker of its own on a tab change (the mock's date, gear, number, label, sky, meter). */}
            {numberHead ? (
              // Graphite (mock .hd): the day over the date, then the weather pill and a raised round gear.
              <>
                <PopShrinkPart part="fade">
                <ArriveView>
                  <Text className="text-caption font-medium text-muted-foreground">{now.toLocaleDateString(displayLocale(), { weekday: 'long' })}</Text>
                  <Text className="font-semibold text-foreground" style={{ fontSize: 17, letterSpacing: -0.17 }}>
                    {now.toLocaleDateString(displayLocale(), { day: 'numeric', month: 'long' })}
                  </Text>
                </ArriveView>
                </PopShrinkPart>
                <View className="min-w-0 shrink flex-row items-center gap-2.5" pointerEvents="box-none">
                  {/* HOUP-760: the pill is the fold's sky part; it fades into the bare temperature and the hourly chart. */}
                  {(sky || skyWaiting) && (
                    <PopShrinkPart part="sky" className="min-w-0 shrink">
                    <ArriveView className="min-w-0 shrink">
                    {/* HOUP-764: the pill keeps its place while the weather loads, so it rises with the page. */}
                    {!sky ? <WeatherPillPlace /> : (
                    <PopSkyFold
                      Icon={iconAndLabelForCode(sky.weatherCode).Icon}
                      tempC={sky.tempC}
                      hours={sky.ahead}
                      ink={GRAPHITE_COLORS.text}
                      iconInk={GRAPHITE_SKY_CHART.dotFill}
                      faceStyle={GRAPHITE_SKY_FACE}
                    >
                    <WeatherPill
                      Icon={iconAndLabelForCode(sky.weatherCode).Icon}
                      label={iconAndLabelForCode(sky.weatherCode).label}
                      temp={Math.round(sky.tempC)}
                      headline={skyLine}
                      open={ribbonOpen}
                      onToggle={ribbon.length > 0 ? toggleRibbon : undefined}
                      grow={skyGrow}
                    />
                    </PopSkyFold>
                    )}
                    </ArriveView>
                    </PopShrinkPart>
                  )}
                  <PopShrinkPart part="fade">
                  <ArriveView>
                  <Pressable
                    onPress={() => setCustomizeOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Customize summary"
                    hitSlop={5}
                    className="h-[38px] w-[38px] items-center justify-center rounded-full bg-card"
                    style={{ boxShadow: material.cardShadow }}
                  >
                    <Settings size={19} className="text-muted-foreground" />
                  </Pressable>
                  </ArriveView>
                  </PopShrinkPart>
                </View>
              </>
            ) : (
              <>
                <PopShrinkPart part="fade">
                <ArriveView>
                  <Text className="text-caption text-muted-foreground">{todayLabel}</Text>
                </ArriveView>
                </PopShrinkPart>
                <PopShrinkPart part="fade" className="min-w-0 shrink">
                <ArriveView className="min-w-0 shrink flex-row items-center gap-2">
                  <Pressable
                    onPress={() => setCustomizeOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Customize summary"
                    hitSlop={8}
                  >
                    <Settings2 size={16} className="text-muted-foreground" />
                  </Pressable>
                </ArriveView>
                </PopShrinkPart>
              </>
            )}
          </View>
          )}
          {/* Hearth v2 (day ribbon): the weather sits in the top right beside
              the Hero and opens the hourly ribbon under it (features/home/sky.tsx). */}
          {/* Pop (Guy's pick B, Dec 6): the count on the left and a side stack on
              the right, the weather as a sticker in the colour of the sky and
              each tip as a small coloured tile, so the space beside the number
              is not left blank. The meter runs under both. */}
          {popSide && (
            <>
              {/* Guy's pick B with fold F1 (Dec 11, HOUP-842): the weather and the tips in one sky band under the
                  date, the count with the people stacked beside it, then the meter (core POP_SKY_BAND). Web twin: summary-hero.tsx. */}
              {sky ? (
                <ArriveView style={{ marginTop: POP_SKY_BAND.topGap }}>
                  <PopSkyBand
                    weather={sky}
                    headline={skyLine}
                    tips={tips}
                    open={ribbonOpen}
                    onToggle={toggleRibbon}
                    canExpand={ribbon.length > 0}
                    now={now}
                    onSettings={() => setCustomizeOpen(true)}
                  />
                </ArriveView>
              ) : (
                // The Weather tile off: the band holds the tips alone (or only the gear) and fades as the header folds.
                <PopShrinkPart part="fade" style={{ marginTop: POP_SKY_BAND.topGap }}>
                  <PopSkyBand tips={tips} open={false} onToggle={toggleRibbon} canExpand={false} now={now} onSettings={() => setCustomizeOpen(true)} />
                </PopShrinkPart>
              )}
              {skyNote && (
                <PopShrinkPart part="fade">
                  <SkyNote reason={skyNote} onSetLocation={() => router.push('/settings/house')} />
                </PopShrinkPart>
              )}
              {/* The count row (round 4 G): the count, "to do today" with the date under it, the people spread down the right end. */}
              {popSide && (
                <View className="flex-row items-stretch justify-between gap-3" style={{ marginTop: POP_SKY_BAND.countGap - 12 }} pointerEvents="box-none">
                  <View className="min-w-0 shrink flex-row items-center" style={{ gap: POP_SKY_BAND.labelGap }} pointerEvents="box-none">
                    {/* All clear keeps the number and takes three marker ticks
                        across it, because the stamp already says the words. */}
                    {countEnabled && (
                      <>
                        <PopShrinkPart part="num" fontPx={POP_SKY_BAND.numPx} pointerEvents="none">
                          <PendingProgress progress={progress} openIds={openTodayIds}>
                            {(shown) => <HeroLede size="section" valuePx={POP_SKY_BAND.numPx} value={shown.left} ticked={shown.left === 0} />}
                          </PendingProgress>
                        </PopShrinkPart>
                        <View style={{ gap: POP_SKY_BAND.dateGap }} pointerEvents="none">
                          <PopShrinkPart part="label" pointerEvents="none">
                            <ArriveView>
                              <Text className="text-foreground" style={[POP_LABEL_FACE, { fontSize: POP_SKY_BAND.labelPx, lineHeight: Math.round(POP_SKY_BAND.labelPx * POP_SKY_BAND.labelLineHeight) }]}>
                                {allClear ? 'all clear today' : 'to do today'}
                              </Text>
                            </ArriveView>
                          </PopShrinkPart>
                          <PopShrinkPart part="fade" pointerEvents="none">
                            <PopHeaderDate now={now} />
                          </PopShrinkPart>
                        </View>
                      </>
                    )}
                    {!countEnabled && (
                      <PopShrinkPart part="fade" pointerEvents="none">
                        <PopHeaderDate now={now} />
                      </PopShrinkPart>
                    )}
                  </View>
                  {/* HOUP-172: who is on the hook today, one person a line beside the count (it fades as the header folds). */}
                  {!allClear && (showWhosOnHook || showUnassignedChip) && (
                    <PopShrinkPart part="chips" className="shrink-0">
                      <PeopleRow stacked>
                        {showWhosOnHook &&
                          assigneeIds.map((id) => (
                            <PersonChip
                              key={id}
                              avatar={(size) => <PersonAvatar userId={id} profiles={memberProfiles} size={size} />}
                              label={id === currentUserId ? 'You' : memberLabel(id, memberProfiles)}
                              count={countFor(id)}
                              avatarPx={POP_SKY_BAND.avatarPx}
                            />
                          ))}
                        {showUnassignedChip && <PersonChip unassigned label={`${unassigned} unassigned`} />}
                      </PeopleRow>
                    </PopShrinkPart>
                  )}
                </View>
              )}
              {/* Pop keeps the meter at full once the day is done, as the mock does: taken away at 0,
                  everything under it jumped up a line just before All clear. It moves with the count. */}
              {/* Round 4 G (HOUP-884): the today bar, one segment per item by state, the card's item in the card's colour.
                  Tap a segment for its card; hold for the key. A day with nothing left is one full segment. */}
              {countEnabled && (
                <PopShrinkPart part="meter" pointerEvents="box-none" style={{ marginTop: POP_TODAY_BAR.topGap - 12, zIndex: 5 /* the hold key draws over what follows */ }}>
                  <ArriveView>
                    <TodayBar
                      segments={barSegments}
                      currentId={allClear ? null : pickedId ?? cardTop.id}
                      pickable={queueIds}
                      onPick={(id) => {
                        const to = pager.current?.goTo(id) ?? null;
                        steerMark(to);
                        return to;
                      }}
                      link={nowLink}
                    />
                  </ArriveView>
                </PopShrinkPart>
              )}
            </>
          )}
          {!popSide && (countEnabled || sky || skyNote) && (
            <View className="flex-row items-end justify-between gap-3" pointerEvents="box-none">
              <View className="min-w-0 flex-1" pointerEvents="box-none">
                {countEnabled &&
                  (progress.left === 0 && !material.pop ? (
                    // Graphite's folding head: All clear has no count to fold, so it fades with the date (HOUP-760).
                    <PopShrinkPart part="fade">
                    <HeroLede
                      size="section"
                      value="All clear"
                      caption={progress.done > 0 ? `${progress.done} done today` : 'Nothing on today'}
                    />
                    </PopShrinkPart>
                  ) : (
                    <PendingProgress progress={progress} openIds={openTodayIds}>
                      {(shown) => (
                        <HeroLede
                          size="home"
                          value={shown.left}
                          label="to do today"
                          // Graphite (mock .hn): the done count and yours sit under the label.
                          caption={numberHead ? `${shown.done} of ${shown.total} done${currentUserId && countFor(currentUserId) > 0 ? `, ${countFor(currentUserId)} yours` : ''}` : undefined}
                          ticked={shown.left === 0}
                          meter={{ done: shown.done, total: shown.total }}
                        />
                      )}
                    </PendingProgress>
                  ))}
              </View>
              {sky && !popTop && !numberHead && (
                <SkyBlock weather={sky} headline={skyLine} open={ribbonOpen} onToggle={toggleRibbon} canExpand={ribbon.length > 0} />
              )}
              {skyNote && (
                <PopShrinkPart part="fade">
                  <SkyNote reason={skyNote} onSetLocation={() => router.push('/settings/house')} />
                </PopShrinkPart>
              )}
            </View>
          )}
          {sky && ribbonOpen && ribbon.length > 0 && (
            <PopShrinkPart part="fade">
              <DayRibbon hours={ribbon} />
            </PopShrinkPart>
          )}
          {/* HOUP-172 (item 3): people line — who's on the hook today, current user first, plus an amber unassigned nudge. */}
          {!popSide && (showWhosOnHook || showUnassignedChip) && (
            <PopShrinkPart part="chips">
            <PeopleRow>
              {showWhosOnHook &&
                assigneeIds.map((id) => (
                  <PersonChip
                    key={id}
                    avatar={(size) => <PersonAvatar userId={id} profiles={memberProfiles} size={size} />}
                    label={id === currentUserId ? 'You' : memberLabel(id, memberProfiles)}
                    count={countFor(id)}
                  />
                ))}
              {showUnassignedChip && <PersonChip unassigned label={`${unassigned} unassigned`} />}
            </PeopleRow>
            </PopShrinkPart>
          )}
          {heroOn('streak') && streak >= 1 && (
            <PopShrinkPart part="chips" className="flex-row items-center gap-1.5">
              <Flame size={14} className="text-warning" />
              <Text className="text-body font-medium text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                {streak}-day all-clear streak
              </Text>
            </PopShrinkPart>
          )}
          {!popSide && tips.map((tip) => (
            <PopShrinkPart part="fade" key={tip.key} className="flex-row items-center gap-2.5">
              <View className="h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-muted" style={tipChip}>
                <tip.Icon size={15} className="text-foreground" color={tipChip ? popInk : undefined} />
              </View>
              <Text className="min-w-0 flex-1 text-body text-foreground">{tip.text}</Text>
            </PopShrinkPart>
          ))}
          {/* Hearth v2: the home-group pulse tiles are opt-in shortcuts, one
              compact row of at most SHORTCUTS_CAP (web summary-hero.tsx). */}
          {!popSide && shortcuts.length > 0 && (
            <PopShrinkPart part="fade" className="flex-row gap-2">
              {shortcuts.map((tile) => (
                // Each tile is one part of Graphite's page rise; a plain View elsewhere.
                <ArriveView only="rise" key={tile.key} className="min-w-0 flex-1">
                  {tile.node}
                </ArriveView>
              ))}
            </PopShrinkPart>
          )}
        </View>
        </PopShrinkHeader>

        {/* First week: a new household's first steps, under the lede. */}
        <FirstWeek
          groupId={group?.id}
          groupCreatedAt={group?.created_at}
          memberCount={groupMembers.length}
          hasCost={costItemsList.length > 0}
          style={showIf(!shownLens)}
        />

        {/* Hearth v2 (Pulse): the Now card, paging through the next few
            things. Tap opens the item; only a task or reminder can be slid to
            finish, and finishing celebrates, then brings the next one in. */}
        {/* Always mounted: under Pop the last card is still drawn while it is
            stamped and peels off, after its item has left the queue. With
            nothing to show it renders nothing. */}
        <NowCardPager
          items={nextUpCards.length ? nextUpCards : nowCards}
          style={showIf(popSide || !shownLens)}
          gap={COLUMN_GAP}
          fill={cardFill}
          onTop={popSide ? onCardTop : undefined}
          handle={pager}
          link={nowLink}
        />
        {/* Round 4 G: Back, where the card is, Next card (the card has no strip of its own under the bar). */}
        {popSide && countEnabled && (nowCards.length > 0 || nextUpCards.length > 0) && (
          <View style={{ marginTop: POP_TODAY_BAR.nav.gap - COLUMN_GAP }}>
            <NowCardNav
              index={cardTop.index}
              count={allClear ? 0 : cardTop.count}
              doneToday={progress.done}
              onBack={() => steerMark(pager.current?.back())}
              onNext={() => steerMark(pager.current?.next())}
            />
          </View>
        )}

        {/* Round 4 G + tiles A2 (HOUP-885): Budget, Bills and Groceries under the card, equal height; a tap
            switches the list below and the card and the bar stay. */}
        {popSide && shortcuts.length > 0 && (
          <View className="flex-row items-stretch" style={{ gap: POP_HOME_CHIP.gap, marginTop: POP_HOME_CHIP.topGap - COLUMN_GAP }}>
            {shortcuts.map((tile) => (
              <View key={tile.key} className="min-w-0 flex-1">
                {tile.node}
              </View>
            ))}
          </View>
        )}

        {/* Meal plan: tonight's dinner, one row (hub.meals). */}
        <TonightMeal groupId={group?.id} style={showIf(!shownLens)} />

        {/* Hearth v2: filtered to a shortcut, Home shows only that Space, so
            the feed steps aside. Otherwise the feed: its title is
            the range picker and the filter button sits at its end (H5, the
            controls on the line they scope), then rows grouped under
            Earlier / Today / Tomorrow / weekday headers. */}
        {agendaVisible && (
          // Hearth v2 (Feed, H4): the feed sits on the ground and each day is
          // its own card under a micro-label day header, mirroring web.
          <View className="gap-3" style={showIf(!shownLens)}>
            {/* While a shortcut shows its Space the feed is hidden and does not redraw (HOUP-905: redrawing
                it took about half of a chip tap). Held from the tap itself (`lens`) until the Space has gone
                again (`shownLens`), so going back draws it once, with what is current. */}
            <StillWhile still={lens != null || shownLens != null}>
            <ArriveView>
            <FeedControls
              range={heroRange}
              onRangeChange={setHeroRange}
              count={openCount(visibleHeroItems)}
              rangeCounts={rangeCounts}
              typeOptions={typeOptions}
              type={activeType}
              onTypeChange={setTypeFilter}
              mineOnly={mineOnly}
              onMineChange={setMineOnly}
              privateOnly={privateOnly}
              onPrivateChange={setPrivateOnly}
              filtered={isHeroFeedFiltered(feedFilter)}
            />
            </ArriveView>

            {/* HOUP-893: comments by others you have not opened yet (row comments, unread B). */}
            <NewCommentsCard className="mx-4" supabase={getCurrentSupabaseClient()} groupId={group?.id} memberProfiles={memberProfiles} />

            {visibleHeroItems.length === 0 ? (
              <Card className="rounded-3xl px-4">
                <Text className="py-2 text-center text-body text-muted-foreground">
                  {heroItems.length === 0
                    ? householdVisible
                      ? 'Nothing on the agenda. Tap + to add a task.'
                      : 'Nothing on the agenda.'
                    : 'No items match the current filters.'}
                </Text>
              </Card>
            ) : (
              // HOUP-965: the top rows draw first, the rest a few per frame (ui DrawInSteps).
              // HOUP-1023: Tomorrow is always drawn, as a carried row lands in it; the end marker takes no room in the gap-3 column.
              <DrawInSteps groups={feedGroups} items={(g) => g.items} drawThrough={(g) => g.key === tomorrowISO} gap={12}>
              {(feedGroup, drawn) => (
                <View key={feedGroup.key} className="gap-1.5">
                  <FeedHeader
                    groupKey={feedGroup.key}
                    label={feedGroup.label}
                    landAfter={feedGroup.key === tomorrowISO ? tomorrowLandAfter : undefined}
                    called={tomorrowCalled && feedGroup.key === tomorrowISO && feedGroup.items.length === 0}
                    ids={feedGroup.key === tomorrowISO ? tomorrowIds : undefined}
                    onAdd={
                      !/^\d{4}-\d{2}-\d{2}$/.test(feedGroup.key) || !addOnDayItems(feedGroup.key).length
                        ? undefined
                        : householdVisible && group
                          ? () => setQuickDay((d) => (d === feedGroup.key ? null : feedGroup.key))
                          : (anchor) => setAddOn({ anchor, date: feedGroup.key })
                    }
                  />
                  {quickDay === feedGroup.key && group && (
                    <TaskQuickAdd
                      groupId={group.id}
                      defaultDue={feedGroup.key}
                      autoFocus
                      placeholder={`Add a to-do for ${feedGroup.label}`}
                      onAdd={(task) => writeRow(task)}
                      onClose={() => setQuickDay(null)}
                      trailing={<DayMoreButton label={feedGroup.label} onOpen={(anchor) => setAddOn({ anchor, date: feedGroup.key })} />}
                    />
                  )}
                  {material.pop ? (
                    // Pop: each row is its own sticker (Guy, Dec 5: "C only for home dashboard").
                    <View style={ROW_STICKER_GAP}>
                      {drawn.map((item) => {
                        const tone = feedRowTone(item, feedGroup.key, todayISOStr);
                        const night = material.scheme === 'dark';
                        return (
                          <PopRowLeave key={item.id} id={item.id} open={!item.done} gap={ROW_STICKER_GAP.gap}>
                            {/* Tomorrow's rows: a row carried there lands in its sorted place, under one of them. */}
                            <PopLiftSlot place={feedGroup.key === tomorrowISO ? 'tomorrow' : null} id={item.id} ids={feedGroup.key === tomorrowISO ? tomorrowIds : undefined}>
                              <RowSticker
                                fill={tone ? POP_DUE_FILL[tone][night ? 'night' : 'day'] : null}
                                bands={memberColors(item, memberIds, night)}
                                night={night}
                              >
                                {renderHeroRow(item)}
                              </RowSticker>
                            </PopLiftSlot>
                          </PopRowLeave>
                        );
                      })}
                    </View>
                  ) : (
                    <Card className="gap-0 rounded-3xl py-0">
                      <View className="px-4">
                        <DividedRows>{drawn.map(renderHeroRow)}</DividedRows>
                      </View>
                    </Card>
                  )}
                </View>
              )}
              </DrawInSteps>
            )}
            {cappedFeed.hidden > 0 && <ShowMoreRow card label={showMoreLabel(cappedFeed.hidden, 'item', 'items')} onPress={() => setFeedOpen(true)} />}
            {/* The way into the full Tasks page, as a quiet link under the
                feed (same as web's today-hero). */}
            {householdVisible && (
              <Pressable
                onPress={() => router.push('/tasks')}
                accessibilityRole="link"
                className="min-h-[44px] flex-row items-center gap-1 self-start px-1"
              >
                <Text className="text-body font-medium text-primary">All tasks</Text>
                <ChevronRight size={16} className="text-primary" />
              </Pressable>
            )}
            </StillWhile>
          </View>
        )}

        {/* Hearth v2: Spaces, the sections' own tiles, under the feed. Home
            is one dashboard: Budget and Bills are always here, and a
            shortcut filters Home down to its own Space, expanded (same
            order as web: Groceries, Budget, Bills, Setup, Home Search). */}
        {/* HOUP-965: the tiles sit below the fold, so they draw a frame after the top of Home (ui DrawLater). */}
        <DrawLater>
        <Text className="-mb-1 px-1 pt-2 text-micro-label uppercase text-muted-foreground" style={showIf(!shownLens)}>
          Tiles
        </Text>
        {/* Every module's Spaces (core slots/home-spaces.ts), drawn by HOME_SPACE_VIEWS.
            Cards stay mounted while a shortcut hides them, so turning it
            off doesn't rebuild them; tiles sit in one row, and a tile's
            shortcut shows it alone, expanded. */}
        {spaces
          .filter(({ space }) => space.size === 'card')
          .map(({ space, shown, expanded }) => (
            <View key={space.key} style={showIf(shown)}>
              <HomeSpace spaceKey={space.key} {...spaceProps} expanded={expanded} />
            </View>
          ))}
        {spaces
          .filter(({ space, expanded }) => space.size === 'tile' && expanded)
          .map(({ space }) => (
            <HomeSpace key={space.key} spaceKey={space.key} {...spaceProps} expanded />
          ))}
        <View className="flex-row flex-wrap gap-3" style={showIf(!shownLens)}>
          {spaces
            .filter(({ space }) => space.size === 'tile')
            .map(({ space }) => (
              <HomeSpace key={space.key} spaceKey={space.key} {...spaceProps} expanded={false} />
            ))}
        </View>
        </DrawLater>

        <HeroCustomizeSheet
          open={customizeOpen}
          onOpenChange={setCustomizeOpen}
          config={heroConfig}
          onToggle={setModule}
          countdown={countdown}
          onCountdownChange={setCountdown}
          onCountdownFlush={flushCountdown}
        />
  
        <ActionMenu
          anchor={addOn?.anchor ?? null}
          onClose={() => setAddOn(null)}
          items={addOn ? addOnDayItems(addOn.date).map((it) => ({ ...it, onPress: () => { setAddOn(null); it.onPress(); } })) : []}
        />

        {newCostOn && (
          <CostModal
            key={newCostOn}
            open
            groupId={group.id}
            currentUserId={currentUserId}
            defaultStartDate={newCostOn}
            onClose={() => setNewCostOn(null)}
            onSave={(item) => {
              writeCost(item);
              setNewCostOn(null);
            }}
          />
        )}

        <HouseholdTaskModal
          key={editingTask?.id ?? `new-${newTaskDue ?? ''}`}
          initialDueDate={editingTask ? undefined : newTaskDue}
          open={modalOpen}
          task={editingTask}
          groupId={group.id}
          currentUserId={currentUserId}
          groupMembers={groupMembers}
          memberProfiles={memberProfiles}
          // HOUP-191: `key={editingTask?.id ?? 'new'}` remounts the sheet
          // the instant `editingTask` clears — clearing it in the same tick
          // as `setModalOpen(false)` used to skip the 250ms exit animation
          // entirely (remounted instance starts already-closed), and on Save
          // let the store write reorder/remove the row while the old sheet
          // was still visible above it. Every path below closes immediately
          // and defers clearing `editingTask` (plus any write) until the
          // exit animation finishes.
          onClose={() => {
            setModalOpen(false);
            setTimeout(() => {
              setEditingTask(undefined);
              setNewTaskDue(undefined);
            }, MOTION_DURATIONS_MS.exit);
          }}
          onSave={(saved) => {
            setModalOpen(false);
            setTimeout(() => {
              writeRow(saved);
              setEditingTask(undefined);
              setNewTaskDue(undefined);
            }, MOTION_DURATIONS_MS.exit);
          }}
          onDelete={(taskId) => {
            setModalOpen(false);
            const deleted = editingTask;
            setTimeout(() => {
              softDeleteRow(taskId);
              if (deleted) taskDeleteUndo.addAndShow(deleted);
              setEditingTask(undefined);
            }, MOTION_DURATIONS_MS.exit);
          }}
        />

        {eventsVisible && (
          <EventModal
            key={editingEvent?.id ?? `no-event-${newEventOn ?? ''}`}
            defaultDate={editingEvent ? undefined : newEventOn}
            open={eventModalOpen}
            event={editingEvent ?? undefined}
            groupId={group.id}
            showBudget={modules.feature('calendar.budget')}
            costCents={linkedCostOf(editingEvent)?.amount ?? null}
            onClose={() => {
              setEventModalOpen(false);
              setTimeout(() => {
                setEditingEvent(null);
                setNewEventOn(undefined);
              }, MOTION_DURATIONS_MS.exit);
            }}
            onSave={(saved, costCents) => {
              setEventModalOpen(false);
              setTimeout(() => {
                saveEvent(saved, costCents);
                setEditingEvent(null);
              }, MOTION_DURATIONS_MS.exit);
            }}
            onDelete={() => {
              setEventModalOpen(false);
              const deleted = editingEvent;
              setTimeout(() => {
                if (deleted) deleteEvent(deleted);
                setEditingEvent(null);
              }, MOTION_DURATIONS_MS.exit);
            }}
          />
        )}
        </ScrollWindowContext.Provider>
      </KeyboardAwareScrollView>
      {/* Pop stamps All clear across Home; the other themes take the
          screen of their own (Guy's pick "clear", 2026-12-07). It is drawn over the
          screen, outside the page that scrolls: inside it the stamp sat in the middle of
          the whole page, far below what is on screen. */}
      {material.pop ? (
        <AllClearStamp
          open={allClearOpen}
          onDismiss={() => setAllClearOpen(false)}
          streak={heroOn('streak') && streak >= 1 ? `${streak + 1} days in a row` : undefined}
          onHit={hitPopPage}
          delayMs={allClearDelay}
        />
      ) : (
        <Moment
          open={allClearOpen}
          onDismiss={() => setAllClearOpen(false)}
          title="All clear"
          caption="Everything on today is done."
          detail={heroOn('streak') && streak >= 1 ? `${streak + 1}-day all-clear streak` : undefined}
        />
      )}
    </ScreenBackground>
  );
}

/** Graphite's bare temperature on the folded bar (the Graphite mock: weight 600, -0.02 em). */
const GRAPHITE_SKY_FACE = { fontWeight: '600', letterSpacing: -0.02 * GRAPHITE_SKY_CHART.tempPx } as const;

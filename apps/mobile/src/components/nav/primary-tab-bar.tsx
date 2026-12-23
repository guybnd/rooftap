// HOUP-68: native port of apps/web/src/components/section-switcher.tsx's
// `SectionTabBar` (decision 3: primary tab set + section-switcher sheet, 10
// sections exceed a native tab bar). This is a hand-rolled overlay, not
// Expo Router's `Tabs` — Tabs (React Navigation bottom-tabs under the hood)
// has no built-in way to host a raised center FAB column the way the web
// bar does, so the same 2-left / FAB-column / 2-right(+More) layout is
// reproduced directly here and driven by the route's section (lib/route-now.ts,
// mirrors web's `getSectionByPath`) rather than by a tab navigator's own active-route state.
//
// HOUP-142: previously called bare getEnabledSections() (declaration order,
// no hidden filter) — the Settings > Navigation panel's order_sections /
// hidden_sections were persisted but silently inert here. Now mirrors
// apps/web/src/components/app-sidebar.tsx (useTabBarSections, shared with
// the (tabs) navigator so page slides follow the bar's order). Also now
// sources overdueCount (Tasks tab + More sheet badges)
// and hands the active section's own navItems to the More sheet — the only
// surface that can reach them, since native has no persistent drawer.
//
// Holding a tab opens TabSlotPickerSheet to choose what sits in that slot
// (core assignTabSlot, saved as the same section_order Settings > Navigation
// edits). The More sheet lists every section, the bar's ones marked, and
// holding one there rearranges them (section-switcher-sheet.tsx).
import * as React from 'react';
import { Pressable, View, type LayoutRectangle } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { MoreHorizontal } from '@homeup/ui/src/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cacheByLook, HoldGesture, PopMarker, Text, cn, haptics, stickerStyle, TabGlide, useThemeMaterial, useStillMotion } from '@homeup/ui';
import { PopTabSweep, type SweepBox } from './pop-tab-sweep';
import { setSweepDirection } from './pop-page-sweep';
import { switchTapped } from '@/lib/switch-times';
import {
  MOTION_DURATIONS_MS,
  POP_HOP,
  POP_TABS,
  springPhysics,
  assignTabSlot,
  helperForPath,
  holdChoices,
  initRecentSections,
  initUpOverviewMemory,
  openAssistantPopup,
  pickRecentSections,
  recordRecentSection,
  reorderVisibleSections,
  sectionHueSwatch,
  sectionHue,
  popPage,
  SAVE_LISTS_PHONE,
  useSaveEveryList,
  popTints as corePopTints,
  splitTabBar,
  useAssistantUnread,
  useModules,
  useNavShiftMs,
  useRecentSectionIds,
  useResumeContext,
  type Section,
  type SectionHueSwatch,
} from '@homeup/core';
import { useOverdueTaskCount } from '@homeup/core/src/hooks/use-overdue-task-count';
import { useCaptureActions } from '@/components/capture/capture-context';
import { useDataCache } from '@/lib/data-cache';
import { nativeStoreEnvironment } from '@/lib/legend/environment';
import { perfMark, perfWatchJs } from '@/lib/perf-log';
import { sectionIcons } from '@/lib/section-icons';
import { useOpenRoute } from '@/lib/tab-routes';
import { currentPath, useRouteSelect } from '@/lib/route-now';
import { CaptureFab } from './capture-fab';
import { SectionSwitcherSheet } from './section-switcher-sheet';
import { TabSlotPickerSheet } from './tab-slot-picker-sheet';
import { useTabBarSections } from './use-tab-bar-sections';
import { appIdle, useTabWarmup } from './tab-warmup';

const HOP_AT = [...POP_HOP.at];
const HOP_Y = [...POP_HOP.y];
const HOP_SX = [...POP_HOP.scaleX];
const HOP_SY = [...POP_HOP.scaleY];
/** The hop turns on the glyph's foot. */
const HOP_FOOT = { transformOrigin: '50% 100%' } as const;
const SWIFT_OUT = Easing.bezier(0.16, 1, 0.3, 1);

// The More sheet's Recent strip reads this device's list from the
// synchronous kv-store, so it's there on the sheet's first frame.
initRecentSections(nativeStoreEnvironment.keyValue);
// This month's last budget totals (core up-overview.ts), so Home and the widget open on them.
initUpOverviewMemory(nativeStoreEnvironment.keyValue);

// A tap's onPress follows its onPressIn well within this; a screen-reader
// activation has no onPressIn at all.
const PRESS_IN_HANDLED_MS = 2000;

// Hold this long on a tab to choose what sits in its slot.
const SLOT_PICK_HOLD_MS = 450;

function OverdueBadge({ count }: { count: number }) {
  return (
    <View className="absolute -top-0.5 right-1 h-4 min-w-[1rem] items-center justify-center rounded-full bg-destructive px-1">
      <Text className="text-[9px] font-semibold leading-none text-white">{count}</Text>
    </View>
  );
}

// Hearth v2 (H2, navigation): one tab's glyph + label. The glyph always
// wears its section's identity hue (`hue`, core section-hues.ts, swatched
// for the theme's ground); the active tab sits on the bar's gliding pebble
// (TabGlide, drawn by the bar) in its own tile hue with its label in the
// glyph hue, inactive labels stay muted. The glyph of a tab just arrived at
// pops once (Hearth §8 "Tab glide"); being active on first paint doesn't.
// `hue` undefined = a neutral tab (More with nothing of its own active).
// Web twin: apps/web/src/components/section-switcher.tsx's SectionTabBar.
type TabFaceProps = {
  Icon: React.ComponentType<{ size?: number; color?: string; className?: string }> | undefined;
  label: string;
  active: boolean;
  hue: SectionHueSwatch | undefined;
  badge: number | null;
  /** Pop: the picked tab's marker colour (the page colour), penned in behind its glyph. */
  popMark?: string;
};

/** Same face: a custom hue is a new swatch object each render, so swatches compare by their colours. */
function sameTabFace(a: TabFaceProps, b: TabFaceProps): boolean {
  const sameHue =
    a.hue === b.hue ||
    (!!a.hue && !!b.hue && a.hue.tile === b.hue.tile && a.hue.glyph === b.hue.glyph && a.hue.glow === b.hue.glow);
  return (
    sameHue &&
    a.Icon === b.Icon &&
    a.label === b.label &&
    a.active === b.active &&
    a.badge === b.badge &&
    a.popMark === b.popMark
  );
}

const TabFace = React.memo(function TabFace({
  Icon,
  label,
  active,
  hue,
  badge,
  popMark,
}: TabFaceProps) {
  const reduceMotion = useStillMotion();
  const faceMaterial = useThemeMaterial();
  const { look } = faceMaterial;
  const pop = useSharedValue(1);
  // Pop: the glyph hops as the marker arrives under it, instead of a plain pop.
  const hop = useSharedValue(0);
  const popTab = !!popMark;
  const wasActive = React.useRef(active);
  // The marker is penned in once the smear has landed, so the bar shows one
  // move and not two.
  const [markIn, setMarkIn] = React.useState(active);
  React.useEffect(() => {
    const arrived = active && !wasActive.current;
    if (arrived && !reduceMotion) {
      if (popTab) {
        // The mock's hop: crouch, jump, land, by core POP_HOP's keys over hopMs.
        hop.value = 0;
        hop.value = withDelay(POP_TABS.hopAtMs, withTiming(1, { duration: POP_TABS.hopMs, easing: Easing.linear }));
      } else {
        pop.value = withSequence(
          withTiming(1.14, { duration: MOTION_DURATIONS_MS.fast, easing: SWIFT_OUT }),
          withTiming(1, { duration: MOTION_DURATIONS_MS.base, easing: SWIFT_OUT })
        );
      }
    }
    wasActive.current = active;
    if (!active) {
      setMarkIn(false);
      return;
    }
    if (!arrived || reduceMotion || !popTab) {
      setMarkIn(true);
      return;
    }
    setMarkIn(false);
    const timer = setTimeout(() => setMarkIn(true), POP_TABS.smearMs);
    return () => clearTimeout(timer);
  }, [active, reduceMotion, pop, hop, popTab]);
  const popStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(hop.value, HOP_AT, HOP_Y) * POP_TABS.hopBy },
      { scaleX: interpolate(hop.value, HOP_AT, HOP_SX) },
      { scaleY: pop.value * interpolate(hop.value, HOP_AT, HOP_SY) },
    ],
  }));

  return (
    <>
      <View className="relative h-7 w-12 items-center justify-center">
        {active && popMark && markIn && <PopMarker color={popMark} seed={5} lines={3} tight={false} inset={{ top: -1, bottom: -1, left: 1, right: 1 }} tilt={-2} penIn />}
        <Animated.View style={[popTab ? HOP_FOOT : null, popStyle]}>
          {Icon && (hue ? <Icon size={20} color={hue.glyph} /> : <Icon size={20} className="text-muted-foreground" />)}
        </Animated.View>
        {badge != null && <OverdueBadge count={badge} />}
      </View>
      <Text
        className={cn('text-[10px] leading-none', active ? 'font-semibold' : 'font-medium text-muted-foreground')}
        style={active && popMark ? { color: look.text, fontWeight: '800' } : active && hue ? { color: hue.glyph } : faceMaterial.pop && look.dark ? { color: look.line } : undefined}
      >
        {label}
      </Text>
    </>
  );
}, sameTabFace);

/**
 * The tab warmup, in its own leaf: it follows every page change (a detail
 * page pushed inside a section too), and the bar itself renders again only
 * when the section changes.
 */
function TabWarmup({ groupId, ...props }: { bar: readonly Section[]; recent: readonly Section[]; current: Section; groupId: string | undefined }) {
  const pathname = useRouteSelect((p) => p ?? '');
  useTabWarmup({ ...props, ready: !!groupId, pathname });
  // After the warmed tabs: the lists of the pages nobody opened, so they are there with no connection (HOUP-1118).
  useSaveEveryList(groupId, { ...SAVE_LISTS_PHONE, idle: appIdle });
  return null;
}

/** A dark Pop look: every tab's icon and picked label in the panel's text colour, the other labels in its quiet one. */
const darkTabHue = cacheByLook((look) => ({ tile: look.panel, glyph: look.text, glow: look.glow }));

type Slot = Pick<LayoutRectangle, 'x' | 'y' | 'width' | 'height'>;

export function PrimaryTabBar() {
  const tabBarMaterial = useThemeMaterial();
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [slotPick, setSlotPick] = React.useState<Section | null>(null);
  const openRoute = useOpenRoute();
  const insets = useSafeAreaInsets();
  const { group, updateUserSettings, isOnline } = useDataCache();
  // Holding + offers Ask while the assistant is on (capture-fab.tsx).
  const modules = useModules();
  const canAsk = modules.feature('capture.ask') && isOnline;
  const assistantUnread = useAssistantUnread();
  const { openCapture } = useCaptureActions();
  const overdueCount = useOverdueTaskCount(group?.id);
  // Which swatch of each section hue the bar wears: the theme's ground
  // (Ember Day/Axis Day light, Ember Night/Axis Night dark).
  const { scheme } = useThemeMaterial();
  // The section only: the bar does not redraw for a detail page pushed inside
  // it. The path itself is read at the tap (`currentPath()`).
  const { currentSection, orderedSections, hiddenSections, visibleSections: enabledSections } =
    useTabBarSections();
  // The hold menu's choices follow the helper of the page you are on; the bar
  // renders again when that helper changes.
  const isModuleOn = (id: Parameters<typeof modules.isEnabled>[0]) => modules.isEnabled(id);
  useRouteSelect((p) => helperForPath(p, isModuleOn)?.id ?? null);
  const currentSectionId = currentSection.id;
  perfMark('tabbar:render', currentSectionId);
  React.useLayoutEffect(() => perfMark('nav:commit', currentSectionId), [currentSectionId]);
  React.useEffect(() => perfMark('nav:effects', currentSectionId), [currentSectionId]);
  // The Recent list is written to the synchronous kv-store (about 16ms of
  // JS) and re-renders this bar, so it waits until the page slide has
  // landed instead of taking frames from it.
  const navShiftMs = useNavShiftMs();
  React.useEffect(() => {
    const timer = setTimeout(() => recordRecentSection(currentSectionId), navShiftMs + 100);
    return () => clearTimeout(timer);
  }, [currentSectionId, navShiftMs]);
  const recentIds = useRecentSectionIds();

  // Fixed 2*+*2 split, mirrors SectionTabBar: 4 visible sections render all
  // inline (2 left + 2 right), otherwise 3 primary (2 left + 1 right) and the
  // rest overflow into the "More" sheet.
  const { primary, overflow } = splitTabBar(enabledSections);
  const barSectionIds = new Set(primary.map((s) => s.id));
  // Back in the app, this page's lists catch up first, then Home's, then the bar's (core resume-stagger.ts).
  useResumeContext(currentSectionId, primary.map((s) => s.id));
  // The bar's own are a tap away already, and so is the one you're on.
  const recentSections = pickRecentSections(recentIds, enabledSections, new Set([...barSectionIds, currentSectionId]));
  // While the app idles after launch, the bar's pages and the recent ones open in the background (HOUP-716).
  const leftTabs = primary.slice(0, 2);
  const rightPrimary = primary.slice(2);
  // The active section, when it lives behind More: the More tab then wears
  // that section's hue, so the bar still says where you are.
  const activeOverflow = overflow.find((s) => s.id === currentSectionId);
  const moreActive = !!activeOverflow;

  // The active section's navItems beyond its own basePath (e.g. Home
  // Search's Map/Appointments/Apartment Checklist) — the More sheet is the
  // only place native can surface these, so it must open even when the
  // active section itself isn't in `overflow` (i.e. it's a primary tab).
  const currentSectionExtraNavItems = currentSection.navItems.filter((item) => item.href !== currentSection.basePath);
  const showMoreTab = overflow.length > 0 || currentSectionExtraNavItems.length > 0;
  const moreHasOverdueBadge =
    overdueCount > 0 && overflow.some((s) => s.navItems.some((i) => i.badge === 'overdueTasks'));

  const sweepToward = React.useRef<(key: string) => void>(() => {});
  const goTo = (section: Section) => {
    // HOUP-203: re-tapping the tab you're already on shouldn't replay a full
    // navigation (remount + transition) — no-op, matching native tab bars.
    if (section.basePath === currentPath()) return;
    // Which way the finger went, for the page's own sweep. Said at the tap:
    // the pages hear of the change (focus, blur) before the bar draws again.
    sweepToward.current(primary.some((p) => p.id === section.id) ? section.id : 'more');
    perfMark('nav:press', section.basePath);
    // Settings > About > Page switches (lib/switch-times.ts).
    switchTapped(section.basePath);
    perfWatchJs(section.basePath, 2500);
    // HOUP-240 stacked a new screen instance per tab tap; `navigate` didn't
    // fix that (it only reuses the route already on top). Section roots are
    // now a Tabs group that keeps each one mounted; openRoute switches tabs
    // in place, or pops back to the group from a detail screen.
    openRoute(section.basePath);
  };

  const pressedInAt = React.useRef(0);

  const chooseForSlot = (slot: Section, chosen: Section) => {
    setSlotPick(null);
    const ids = orderedSections.map((s) => s.id);
    const next = assignTabSlot(ids, hiddenSections, slot.id, chosen.id);
    // Same array back = nothing to move (the section already in the slot).
    if (next.order === ids) return;
    void updateUserSettings(
      next.hidden.length === hiddenSections.length
        ? { section_order: next.order }
        : { section_order: next.order, hidden_sections: next.hidden }
    );
  };

  // The More sheet's rearrange mode hands back every visible section in its
  // new order; hidden ones keep their places in the saved order.
  const reorderSpaces = (visibleIds: string[]) => {
    const ids = orderedSections.map((s) => s.id);
    const next = reorderVisibleSections(
      ids,
      enabledSections.map((s) => s.id),
      visibleIds
    );
    if (next !== ids) void updateUserSettings({ section_order: next });
  };

  // Hearth §8 "Tab glide": one pebble behind the bar travels to whichever
  // tab is active (a primary tab, or More when the active section lives
  // behind it). Tabs report their boxes relative to their group, the groups
  // relative to the bar, which together place the active face.
  const [slots, setSlots] = React.useState<Record<string, Slot>>({});
  // Marker sketch draws no pebble, so its tabs' boxes go unused: recording
  // them re-rendered the whole bar mid-slide whenever the picked tab's bolder
  // label changed its width. Pop needs them: its marker is dragged from the
  // old tab's box to the new one's, and the page sweeps the same way.
  const glides = !tabBarMaterial.sketch || tabBarMaterial.pop;
  const recordSlot = React.useCallback((key: string, { x, y, width, height }: LayoutRectangle) => {
    if (!glides) return;
    setSlots((prev) => {
      const p = prev[key];
      if (p && p.x === x && p.y === y && p.width === width && p.height === height) return prev;
      return { ...prev, [key]: { x, y, width, height } };
    });
  }, [glides]);
  const activeKey = moreActive ? 'more' : primary.some((s) => s.id === currentSectionId) ? currentSectionId : null;
  const activeTab = activeKey ? slots[`tab:${activeKey}`] : undefined;
  const activeGroup = activeKey
    ? slots[leftTabs.some((s) => s.id === activeKey) ? 'group:left' : 'group:right']
    : undefined;
  // The face sits between the tab's pt-1.5 and pb-2, a pixel above centre.
  const glideTarget =
    activeTab && activeGroup
      ? {
          cx: activeGroup.x + activeTab.x + activeTab.width / 2,
          cy: activeGroup.y + activeTab.y + activeTab.height / 2 - 1,
        }
      : null;
  const glideHue = sectionHueSwatch(activeOverflow?.id ?? currentSectionId, scheme).tile;
  // Pop: the marker is dragged from the tab that was picked to the one that
  // is, so the sweep needs both boxes, in the bar's own coordinates.
  const boxFor = (key: string | null): SweepBox | null => {
    if (!key) return null;
    const tab = slots[`tab:${key}`];
    const group = slots[leftTabs.some((s) => s.id === key) || key === 'more' ? (key === 'more' ? 'group:right' : 'group:left') : 'group:right'];
    if (!tab || !group) return null;
    // The marker sits behind the glyph, which is the tab's own width less its
    // label's overhang: the icon box (w-12) is what it covers.
    return { cx: group.x + tab.x + tab.width / 2, width: Math.min(tab.width, 48) };
  };
  React.useEffect(() => {
    sweepToward.current = (key: string) => {
      const was = boxFor(activeKey);
      const now = boxFor(key);
      if (was && now && now.cx !== was.cx) setSweepDirection(now.cx > was.cx ? 1 : -1);
    };
  });
  // One sweep per tab change, set while drawing: the frame that shows the new
  // tab as picked is the sweep's first frame.
  const [sweep, setSweep] = React.useState<{ key: string | null; from: SweepBox | null; to: SweepBox | null; run: number }>({ key: activeKey, from: null, to: null, run: 0 });
  if (activeKey !== sweep.key) setSweep({ key: activeKey, from: boxFor(sweep.key), to: boxFor(activeKey), run: sweep.run + 1 });
  const { from: sweepFrom, to: sweepTo, run: sweepRun } = sweep;
  // Vapor (Pop night): a purple panel bar with a pink drop, white icons and labels.
    const popTints = tabBarMaterial.pop ? corePopTints(popPage(sectionHue(currentSectionId), tabBarMaterial.look)) : null;

  const renderTab = (section: Section) => {
    const active = section.id === currentSectionId;
    const Icon = sectionIcons[section.iconId];
    const showBadge = overdueCount > 0 && section.navItems.some((item) => item.badge === 'overdueTasks');
    return (
      // Hold to choose what sits in this slot. The hold is timed on the UI thread
      // (HoldGesture): a JS timer counted a quick tap as a hold whenever the switch
      // this press-in starts kept the JS thread busy past the finger's lift.
      <HoldGesture
        key={section.id}
        minDuration={SLOT_PICK_HOLD_MS}
        onHold={() => {
          haptics.commit();
          setSlotPick(section);
        }}
      >
      <Pressable
        // Switch on finger-down, like iOS's native tab bar: the bar isn't
        // inside a scroller, so there's no drag a press-in could misread.
        // onPress stays for screen readers, whose activation fires onPress
        // without a press-in; after a real touch it's skipped so the same
        // tap doesn't navigate twice.
        onPressIn={() => {
          pressedInAt.current = Date.now();
          goTo(section);
        }}
        onPress={() => {
          if (Date.now() - pressedInAt.current < PRESS_IN_HANDLED_MS) return;
          goTo(section);
        }}
        accessibilityActions={[{ name: 'longpress', label: 'Choose tab' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'longpress') setSlotPick(section);
        }}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        accessibilityLabel={showBadge ? `${section.label}, ${overdueCount} overdue` : section.label}
        onLayout={(e) => recordSlot(`tab:${section.id}`, e.nativeEvent.layout)}
        className="min-w-[44px] items-center gap-0.5 pb-2 pt-1.5 active:scale-[0.94]"
      >
        <TabFace
          Icon={Icon}
          label={section.shortLabel}
          active={active}
          hue={tabBarMaterial.pop && tabBarMaterial.look.dark ? darkTabHue(tabBarMaterial.look) : sectionHueSwatch(section.id, scheme)}
          badge={showBadge ? overdueCount : null}
          popMark={popTints?.markTab}
        />
      </Pressable>
      </HoldGesture>
    );
  };

  // Marker sketch (Hearth 10.4): the bar floats as one outlined box with an
  // ink drop, and the gliding pebble steps aside.
  const sketch = tabBarMaterial.sketch;
  // Pop (Hearth 10.5): a sticker bar tinted in the page's button colour.
  // A clear strip of page ground above it, so the page ends in one clean
  // line instead of rows peeking past the bar's rounded corners. The roof
  // button sits on the bar as its own sticker (the notch was dropped: Guy,
  // Dec 6, "very bad looking").
  const popStyle = popTints
    ? {
        marginTop: 10,
        marginHorizontal: 10,
        marginBottom: insets.bottom + 8,
        ...stickerStyle({ fill: popTints.barFill, drop: 'l', tone: 'glow', shape: 24 }, tabBarMaterial.look),
      }
    : null;
  return (
    <>
      <TabWarmup bar={primary} recent={recentSections} current={currentSection} groupId={group?.id} />
      <View
        className="relative z-30 shrink-0 flex-row items-stretch border-t border-border/60 bg-background/95"
        style={
          popStyle ??
          (sketch
            ? {
                marginHorizontal: 10,
                marginBottom: insets.bottom + 8,
                ...stickerStyle(
                  {
                    fill: tabBarMaterial.sketchSurface,
                    ink: tabBarMaterial.ink,
                    drop: 'xl',
                    shape: { borderTopLeftRadius: 22, borderTopRightRadius: 14, borderBottomRightRadius: 24, borderBottomLeftRadius: 12 },
                  },
                  tabBarMaterial.look
                ),
              }
            : { paddingBottom: insets.bottom })
        }
      >
        {!sketch && !popTints && <TabGlide target={glideTarget} color={glideHue} />}
        {popTints && (
          <PopTabSweep from={sweepFrom} to={sweepTo} mark={popTints.markTab} fill={popTints.barFill} run={sweepRun} />
        )}
        <View
          className="flex-1 flex-row justify-around"
          onLayout={(e) => recordSlot('group:left', e.nativeEvent.layout)}
        >
          {leftTabs.map(renderTab)}
        </View>
        <View className="relative w-16 shrink-0">
          <CaptureFab
            onPress={() => { haptics.commit(); openCapture(); }}
            onAsk={canAsk ? () => openAssistantPopup() || openRoute('/assistant/new?kind=quick') : undefined}
            choices={canAsk && modules.server('assistant.helpers') ? holdChoices(currentPath(), isModuleOn) : undefined}
            onChoose={(c) => openAssistantPopup(c.helper ? { helper: c.helper } : { plain: true }) || openRoute('/assistant/new?kind=quick')}
            unread={canAsk && assistantUnread > 0}
          />
        </View>
        <View
          className="flex-1 flex-row justify-around"
          onLayout={(e) => recordSlot('group:right', e.nativeEvent.layout)}
        >
          {rightPrimary.map(renderTab)}
          {showMoreTab && (
            <Pressable
              onPress={() => setMoreOpen(true)}
              accessibilityRole="tab"
              accessibilityState={{ selected: moreActive }}
              accessibilityLabel={activeOverflow ? `More, ${activeOverflow.label}` : 'More'}
              onLayout={(e) => recordSlot('tab:more', e.nativeEvent.layout)}
              className="min-w-[44px] items-center gap-0.5 pb-2 pt-1.5 active:scale-[0.94]"
            >
              <TabFace
                Icon={MoreHorizontal}
                label="More"
                active={moreActive}
                hue={activeOverflow ? sectionHueSwatch(activeOverflow.id, scheme) : undefined}
                badge={moreHasOverdueBadge ? overdueCount : null}
                popMark={popTints?.markTab}
              />
            </Pressable>
          )}
        </View>
      </View>

      {showMoreTab && (
        <SectionSwitcherSheet
          open={moreOpen}
          onOpenChange={setMoreOpen}
          sections={enabledSections}
          onReorder={reorderSpaces}
          recentSections={recentSections}
          currentSectionId={currentSectionId}
          onSelect={(section) => {
            setMoreOpen(false);
            goTo(section);
          }}
          currentSectionLabel={currentSection.label}
          currentSectionNavItems={currentSection.navItems}
          overdueCount={overdueCount}
          onSelectNavItem={(href) => {
            setMoreOpen(false);
            // Same as `goTo` above: section roots switch in place, anything
            // else (e.g. /apartment/new) is pushed as a drill-in.
            openRoute(href);
          }}
        />
      )}

      <TabSlotPickerSheet
        slot={slotPick}
        onClose={() => setSlotPick(null)}
        sections={orderedSections}
        barSectionIds={barSectionIds}
        hiddenSectionIds={new Set(hiddenSections)}
        onChoose={(chosen) => slotPick && chooseForSlot(slotPick, chosen)}
      />
    </>
  );
}

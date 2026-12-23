'use client';

// ── FLUX-242/253/269/281: top-of-home summary hero ─────────────────────────────
// Sits directly above TodayHero in the same top full-width slot — a true DOM
// sibling, not a wrapper.
// Hearth composition (FLUX-269): this container fuses the `day`-group modules
// into one whisper + one lede + one people line (gating each fragment on its
// own module's enabled flag), wraps the `home`-group modules in a 2x2 pulse
// tile grid, and renders `header`/`tips` groups via their own `render()`.
// Tap the ⚙ to open the customize sheet and toggle modules — writes land
// immediately, no debounce. (FLUX-281: the hold-to-edit long-press on the
// strip was removed — the gear icon is the sole entry point now.)
//
// Hearth v2 (day ribbon): the weather module is the sky block beside the
// Hero, opening an hourly ribbon under it (sky.tsx); tips are full-size
// lines with a glyph tile; the `home` group is one row of at most
// SHORTCUTS_CAP compact shortcuts, all off by default.
//
// Hearth v2 (Pulse + Feed): the lede is now a Hero count ("3 of 7 left
// today", the count module) on the ground under the coral glow, and the
// next-up item (the nextUp module) moved out of the lede into the Now card
// below it, which slides to finish and pages through the next few things.
// A dated checklist's card opens its list in place, with its own meter.

import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { usePopLook } from '@/hooks/use-pop-look';
import { ArrowUpRight, Bell, CalendarClock, MapPin, Navigation, Settings } from "@/components/ui/icons";
import type { Checklist, ChecklistTaskItem, CostItem, HomeLensKey, HouseholdTask } from '@homeup/core';
import {
  nextUpCard,
  nowCardWords,
  useHomeSky,
  useNowStack,
  heroTips,
  isPopTheme,
  themeKit,
  heroItemEventDetails,
  mapsDirectionsUrl,
  useModules,
  useCurrentCostMonth,
  isModuleShown,
  unassignedCount,
  whosOnHookBuckets,
  type HeroModuleGroup,
  useMinuteClock,
  GRAPHITE_COLORS,
  GRAPHITE_SKY_CHART,
  POP_SKY_BAND,
  POP_TODAY_BAR,
  todayBarCardFill,
  memberLabel,
  type MemberProfiles,
} from '@homeup/core';
import { cn } from '@/lib/utils';
import { HeroLede } from '@/components/ui/hero-lede';
import { useTheme } from '@/components/theme-provider';
import { NowCardPager, useNowCardLink, type NowCardPagerItem } from '@/components/ui/now-card';
import { TodayBar } from '@/components/ui/today-bar';
import { ModuleRowTrailing } from '@/components/module-row-parts';
import { sectionIconFor } from '@/lib/section-icons';
import { TaskChecklistPanel } from '@/app/tasks/task-checklist-panel';
import { AvatarBubble, formatTime12h, type HeroItem } from './hub-shared';
import { iconAndLabelForCode, useWeather } from './use-weather';
import { PeopleRow, PersonChip } from '@/components/ui/person-chip';
import { WeatherPill, WeatherPillPlace } from '@/components/ui/weather-pill';
import { useHeroModuleConfig } from './use-hero-module-config';
import {
  HERO_MODULES,
  TIP_ICON,
  type HeroModule,
  type HeroModuleContext,
} from './hero-modules';
import { HeroCustomizeSheet } from './hero-customize-sheet';
import { PopShrinkHeader, PopShrinkPart } from '@/components/ui/pop-shrink-header';
import { PopSkyFold } from '@/components/ui/pop-sky-fold';
import { DESKTOP_MIN_WIDTH, useMediaQuery } from '@/lib/desktop-layout';
import { DayRibbon, PopHeaderDate, PopSkyBand, SkyBlock, SkyNote, useSkyRibbonOpen } from './sky';
import { displayLocale, POP_HOME_CHIP } from '@homeup/core';

const TIPS_CAP = 2;
/** Shortcuts (the `home` group) show one compact row of at most three. */
export const SHORTCUTS_CAP = 3;

/**
 * Density guardrail (FLUX-256, extracted for testability HOUP-14): caps
 * `modules` to `cap` *rendered* rows, in the given (registry priority) order.
 * Gates on actual render output, not just "enabled" — an
 * enabled-but-not-qualifying module (e.g. tipUv when UV is low) must not
 * steal a slot from a lower-priority module that does qualify.
 */
export function selectRenderedTips(
  modules: Pick<HeroModule, 'key' | 'render'>[],
  ctx: HeroModuleContext,
  cap: number = TIPS_CAP,
): { key: string; node: ReactNode }[] {
  const rendered: { key: string; node: ReactNode }[] = [];
  for (const m of modules) {
    if (rendered.length >= cap) break;
    const node = m.render?.(ctx);
    if (node) rendered.push({ key: m.key, node });
  }
  return rendered;
}

export function SummaryHero({
  lat,
  lng,
  todayCount,
  todayItems,
  nextUp = null,
  memberProfiles,
  currentUserId,
  tasks,
  budgetCents,
  costItems,
  groceryToBuyCount,
  groceryNames,
  setup,
  shopperShortcut,
  today,
  onOpenItem,
  onCompleteItem,
  checklistsById,
  checklistItemsByChecklistId,
  lens,
  onLensChange,
  wide = false,
  band = false,
  beside,
}: {
  lat: number | null;
  lng: number | null;
  todayCount: number;
  /** FLUX-254: today-scoped hero items — independent of the range picker (see page.tsx todayCount). */
  todayItems: HeroItem[];
  /** The next thing coming after today: the card on a day with nothing left (round 4 G, HOUP-884). */
  nextUp?: HeroItem | null;
  memberProfiles: MemberProfiles;
  currentUserId: string | null;
  /** FLUX-254: full task list (unfiltered by range) — only the streak module needs multi-day history. */
  tasks: HouseholdTask[];
  budgetCents: number | null;
  costItems: CostItem[];
  groceryToBuyCount: number;
  /** The names still to buy (the Groceries chip's second line under Pop). */
  groceryNames?: string[];
  setup: { done: number; total: number };
  /** HOUP-434: the Shopper shortcut's figure, null with nothing watched. */
  shopperShortcut: string | null;
  /** 'YYYY-MM-DD', for picking the Now card's item. */
  today: string;
  /** Opens a hub item (core heroItemOpenTarget: checklist, reminder owner, task editor, listing, calendar event). */
  onOpenItem: (item: HeroItem) => void;
  /** Finishes a task or reminder from the Now card's slide. */
  onCompleteItem: (item: HeroItem) => void;
  /** Dated checklists by id and their items, so a checklist's Now card opens in place. Omit while task checklists are off. */
  checklistsById?: Record<string, Checklist>;
  checklistItemsByChecklistId?: Record<string, ChecklistTaskItem[]>;
  /** Hearth v2: the shortcut Home is filtered to (its Space, expanded); the Now card steps aside while one is open. */
  lens: HomeLensKey | null;
  onLensChange: (lens: HomeLensKey | null) => void;
  /**
   * Hearth §13 "Desktop shell": a wide screen lays the summary out as a row,
   * the lede on the left and the day ribbon (always open, there is room)
   * over the Now card on the right, finished with a button, not a slide.
   */
  wide?: boolean;
  /**
   * Desktop Home's Today band (Guy's pick B, 2026-12-05): with the whole
   * width, the lede, the day ribbon and the Now card sit in three columns,
   * the Now card as tall as its own content, with `beside` (Tonight) under it.
   */
  band?: boolean;
  beside?: ReactNode;
}) {
  const { data: weather, error: weatherError } = useWeather(lat, lng);
  const { config, setModule, countdown, setCountdown, flushCountdown } = useHeroModuleConfig();
  const [sheetOpen, setSheetOpen] = useState(false);
  // Modules: budget, bills, groceries, setup and the task-only modules need
  // their module (module-features.ts), whatever the person's config says.
  const modules = useModules();
  const isOn = (key: string) => isModuleShown(key, config, modules.feature);

  const costMonth = useCurrentCostMonth(costItems);
  // Ticks each minute, so a finished event leaves the Now card on its own.
  const now = useMinuteClock();
  const { theme } = useTheme();
  const look = usePopLook();
  // Pop phone-width Home draws Budget, Bills and Groceries as two-line chips under the card (HOUP-885).
  const popChipsOn = isPopTheme(theme) && !wide;
  const ctx: HeroModuleContext = {
    todayCount,
    weather,
    todayItems,
    memberProfiles,
    currentUserId,
    tasks,
    now,
    budgetCents,
    costItems,
    costMonth,
    groceryToBuyCount,
    setup,
    shopperShortcut,
    countdown,
    lens,
    // Tapping the open lens's shortcut again returns to Today.
    onLens: (key) => onLensChange(lens === key ? null : key),
    skyShown: isOn('weather') && weather != null,
    popChips: popChipsOn,
    groceryNames,
  };
  const modulesIn = (group: HeroModuleGroup) =>
    HERO_MODULES.filter((m) => m.group === group && isOn(m.key));

  // selectRenderedTips caps by what actually renders, so an empty shortcut
  // (no bills this week) doesn't take one of the three slots.
  const shortcuts = selectRenderedTips(modulesIn('home'), ctx, SHORTCUTS_CAP);
  // A lens whose shortcut has gone (the list emptied, the module was
  // switched off) closes, so Home never sits filtered with no way back.
  const lensShortcutShown = lens != null && shortcuts.some((t) => t.key === lens);
  useEffect(() => {
    if (lens && !lensShortcutShown) onLensChange(null);
  }, [lens, lensShortcutShown, onLensChange]);
  const renderedTips = selectRenderedTips(modulesIn('tips'), ctx);

  const [ribbonPref, toggleRibbon] = useSkyRibbonOpen();
  const ribbonOpen = wide || ribbonPref;
  // Graphite (kit head "number", mock .hd/.hn): the weather pill and a round gear in the top row,
  // the done count and yours under the label beside the number. Only this head draws a waiting place for the weather.
  const numberHead = themeKit(theme).head === 'number';
  const { sky, waiting: skyWaiting, grow: skyGrow, headline, hours: ribbon, note: skyNote } = useHomeSky({
    on: isOn('weather'),
    weather,
    failed: !!weatherError,
    lat,
    lng,
    now,
    today,
    items: todayItems,
    long: wide,
    hasWaitingPlace: numberHead,
  });
  const showSky = sky != null;

  // FLUX-269 (Hearth H1/H6): the day group fuses into one whisper + one lede +
  // one people line — each fragment gated on its own module's enabled flag so
  // disabling e.g. just `unassignedNudge` only drops its chip, not the row.
  // Hearth v2: the lede is the Hero count (core todayProgress); the Now card
  // pages through the next few things.
  const countEnabled = isOn('count');
  // A finished event counts as done and leaves the Now card. The today bar's mark follows the card on top (core useNowStack).
  const { progress, allClear, queue: nowQueue, pager, onTop, bar } = useNowStack({ items: todayItems, today, now, on: isOn('nextUp') });
  // The mark rides the stack (HOUP-932).
  const nowLink = useNowCardLink();

  const { assigneeIds, countFor } = whosOnHookBuckets(ctx.todayItems, ctx.currentUserId, ctx.memberProfiles);
  const showWhosOnHook = isOn('whosOnHook') && assigneeIds.length > 0;
  const unassigned = unassignedCount(ctx.todayItems);
  const showUnassignedChip = isOn('unassignedNudge') && unassigned > 0;

  const streakModule = HERO_MODULES.find((m) => m.key === 'streak');
  const streakEnabled = isOn('streak');

  // Pop on a phone-width Home (Guy's pick B, Dec 6): the count on the left and
  // a side stack on the right, the weather as a sticker in the colour of the
  // sky and each tip as a small coloured tile; the meter runs under both. The
  // wide Today band keeps its own layout.
  const popTips = isPopTheme(theme) && !wide ? heroTips(weather, ctx.now, isOn) : [];
  // Round 4 (HOUP-883): every Pop phone-width Home has the band row (it holds the gear even with no weather or tips).
  const popSide = isPopTheme(theme) && !wide;
  // The header folds on a phone-width page only (the mock is a phone): a narrow desktop window keeps it still.
  const phoneWidth = useMediaQuery(`(max-width: ${DESKTOP_MIN_WIDTH - 1}px)`);

  const mine = ctx.currentUserId ? countFor(ctx.currentUserId) : 0;
  const lede = !countEnabled ? null : progress.left === 0 ? (
    <HeroLede value="All clear" caption={progress.done > 0 ? `${progress.done} done today` : 'Nothing on today'} />
  ) : (
    <HeroLede
      size="home"
      value={progress.left}
      label="to do today"
      caption={numberHead ? `${progress.done} of ${progress.total} done${mine > 0 ? `, ${mine} yours` : ''}` : undefined}
      meter={{ done: progress.done, total: progress.total }}
    />
  );

  const peopleLine =
    showWhosOnHook || showUnassignedChip ? (
      <PeopleRow stacked={popSide}>
        {showWhosOnHook &&
          assigneeIds.map((id) => (
            <PersonChip
              key={id}
              avatar={(size) => <AvatarBubble userId={id} profiles={ctx.memberProfiles} size={size} />}
              label={id === ctx.currentUserId ? 'You' : memberLabel(id, ctx.memberProfiles)}
              count={countFor(id)}
              avatarPx={popSide ? POP_SKY_BAND.avatarPx : undefined}
            />
          ))}
        {showUnassignedChip && <PersonChip unassigned label={`${unassigned} unassigned`} />}
      </PeopleRow>
    ) : null;

  // One page per queued item: its section tile, what kind of "now" it is, and
  // a coarse countdown on a timed item, warning-tinted within the hour.
  const lists = checklistsById ? { byId: checklistsById, itemsById: checklistItemsByChecklistId ?? {} } : null;
  const toNowCard = (item: HeroItem): NowCardPagerItem => {
    const { glyph, time, source, checklist, checklistItems, opens, ...words } = nowCardWords(item, now, lists);
    const onOpen = opens ? () => onOpenItem(item) : undefined;
    return {
      ...words,
      Icon: glyph === 'viewing' ? CalendarClock : glyph === 'reminder' ? Bell : sectionIconFor(words.sectionId),
      meta: (
        <>
          {time && <span className={cn('font-mono text-xs font-medium tabular-nums', time.soon ? 'text-warning' : 'text-muted-foreground')}>{time.text}</span>}
          {item.module && <ModuleRowTrailing moduleId={item.module.id} detail={item.module.detail} />}
          {source && <span className="text-xs text-muted-foreground">{source}</span>}
        </>
      ),
      body: checklist ? <TaskChecklistPanel checklist={checklist} items={checklistItems} currentUserId={currentUserId} /> : undefined,
      onOpen,
      onComplete: (item.task && !item.task.done) || (item.module?.completable && !item.done) ? () => onCompleteItem(item) : undefined,
      footer: item.task || item.module ? undefined : <EventCardFooter item={item} onOpen={onOpen} />,
    };
  };
  const pagerCards: NowCardPagerItem[] = popSide && allClear && nextUp && isOn('nextUp') ? [nextUpCard(toNowCard(nextUp), nextUp, today)] : nowQueue.map(toNowCard);
  // At night the empty day's card keeps its own colour: a white card would be the brightest thing on a dark page.
  const cardFill = popSide ? todayBarCardFill(look, allClear) : undefined;

  const ribbonNode =
    showSky && ribbonOpen && ribbon.length > 0 ? (
      <div className="relative z-10">
        <DayRibbon hours={ribbon} scroll={wide && ribbon.length > 12} />
      </div>
    ) : null;
  const nowNode =
    (popSide || !lens) && pagerCards.length > 0 ? (
      <div>
        <NowCardPager items={pagerCards} finishAs={wide ? 'button' : 'slide'} fitActive fill={cardFill} onTop={popSide ? onTop : undefined} handle={pager} link={nowLink} />
      </div>
    ) : null;
  const aside = wide && (ribbonNode || nowNode || (band && beside));
  const bandCols = band && aside;

  return (
    <>
      {/* Hearth v2 (Pulse): no card around the lede; it sits on the ground
          under the coral glow. */}
      {/* Pop on a phone-width Home (round 2 "header", picked A): the header folds into a slim bar as the page scrolls. */}
      <PopShrinkHeader
        // Graphite's number head folds too (HOUP-760).
        // Pop keeps its header with a lens open: the chips switch only the list under the card (HOUP-885).
        enabled={(popSide || (numberHead && !wide && countEnabled && !lens)) && phoneWidth}
        graphite={numberHead && !popSide}
        band={popSide}
        className={cn(
          aside && !bandCols && 'grid grid-cols-12 items-start gap-x-10 gap-y-4',
          bandCols && 'grid items-start gap-x-8 gap-y-4',
          bandCols && (ribbonNode ? 'grid-cols-[minmax(280px,0.8fr)_minmax(0,1fr)_minmax(0,1.25fr)]' : 'grid-cols-[minmax(280px,1fr)_minmax(0,1.4fr)]'),
        )}
      >
      <section className={cn('relative flex flex-col gap-3 px-1 pt-1', aside && !bandCols && 'col-span-5')} aria-label="Today summary">
        {/* Pop (round 4 top A, HOUP-883): no date-only top row; the date sits under "to do today" and the gear beside the band. */}
        {!popSide && (
        <div className="relative z-10 flex items-center justify-between gap-4">
          <PopShrinkPart part="fade">
            {numberHead ? (
              <p className="flex flex-col">
                <span className="text-xs font-medium text-muted-foreground">{ctx.now.toLocaleDateString(displayLocale(), { weekday: 'long' })}</span>
                <span className="text-[17px] font-semibold tracking-[-0.01em] text-foreground">{ctx.now.toLocaleDateString(displayLocale(), { day: 'numeric', month: 'long' })}</span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {ctx.now.toLocaleDateString(displayLocale(), { weekday: 'short', month: 'short', day: 'numeric' })}
              </p>
            )}
          </PopShrinkPart>
          <div className={cn('flex min-w-0 items-center', numberHead ? 'gap-2.5' : 'shrink-0 gap-2')}>
            {/* HOUP-760: the pill is the fold's sky part; it fades into the bare temperature and the hourly chart. */}
            {(sky || skyWaiting) && numberHead && (
              <PopShrinkPart part="sky" className="min-w-0 shrink">
                {/* HOUP-764: the pill keeps its place while the weather loads, so it arrives with the page. */}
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
                    headline={headline}
                    grow={skyGrow}
                    open={ribbonOpen}
                    // The wide band always shows the ribbon in its own column, so the pill only opens it on narrow screens.
                    onToggle={!wide && ribbon.length > 0 ? toggleRibbon : undefined}
                  />
                </PopSkyFold>
                )}
              </PopShrinkPart>
            )}
            <PopShrinkPart part="fade" className={cn('flex items-center', numberHead ? 'gap-2.5' : 'shrink-0 gap-2')}>
            {sky && !popSide && !numberHead && (
              <SkyBlock compact weather={sky} headline={headline} open={ribbonOpen} onToggle={toggleRibbon} canExpand={!wide && ribbon.length > 0} />
            )}
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Customize summary"
              className={cn(
                'flex shrink-0 items-center justify-center text-muted-foreground hover:text-foreground',
                numberHead ? 'h-[38px] w-[38px] rounded-full bg-card shadow-[var(--soft-drop-m)]' : 'h-7 w-7 rounded-lg hover:bg-muted'
              )}
            >
              <Settings className={numberHead ? 'h-[19px] w-[19px]' : 'h-4 w-4'} />
            </button>
            </PopShrinkPart>
          </div>
        </div>
        )}
        {popSide && (
          <>
            {/* Guy's pick B with fold F1 (Dec 11, HOUP-842): the weather and the tips in one sky band under the
                date, the count with the people stacked beside it, then the meter (core POP_SKY_BAND). Phone twin: home/index.tsx. */}
            {sky ? (
              <div className="relative z-10" style={{ marginTop: POP_SKY_BAND.topGap }}>
                <PopSkyBand
                  weather={sky}
                  headline={headline}
                  tips={popTips.map((tip) => ({ key: tip.key, tag: tip.tag, Icon: TIP_ICON[tip.glyph] }))}
                  open={ribbonOpen}
                  onToggle={toggleRibbon}
                  canExpand={ribbon.length > 0}
                  now={ctx.now}
                  onSettings={() => setSheetOpen(true)}
                />
              </div>
            ) : (
              // The Weather tile off: the band holds the tips alone (or only the gear) and fades as the header folds.
              <PopShrinkPart part="fade" className="relative z-10" style={{ marginTop: POP_SKY_BAND.topGap }}>
                <PopSkyBand
                  tips={popTips.map((tip) => ({ key: tip.key, tag: tip.tag, Icon: TIP_ICON[tip.glyph] }))}
                  open={false}
                  onToggle={toggleRibbon}
                  canExpand={false}
                  now={ctx.now}
                  onSettings={() => setSheetOpen(true)}
                />
              </PopShrinkPart>
            )}
            {skyNote && (
              <PopShrinkPart part="fade" className="relative z-10">
                <SkyNote reason={skyNote} />
              </PopShrinkPart>
            )}
            {/* The count row (round 4 G): the count, "to do today" with the date under it, the people spread down the right end. */}
            {popSide && (
              <div className="relative z-10 flex items-stretch justify-between gap-3" style={{ marginTop: POP_SKY_BAND.countGap - 12 }}>
                {/* The count's h1 already keeps 10 px after the number for its screen-reader label, so the row adds the rest of the mock's gap. */}
                <div className="flex min-w-0 items-center" style={{ gap: POP_SKY_BAND.labelGap - 10 }}>
                  {countEnabled && (
                      <>
                        <PopShrinkPart part="num" fontPx={POP_SKY_BAND.numPx} className="pointer-events-none shrink-0">
                          <HeroLede size="section" valuePx={POP_SKY_BAND.numPx} value={progress.left} label={<span className="sr-only">{allClear ? 'all clear today' : 'to do today'}</span>} />
                        </PopShrinkPart>
                        <span className="flex shrink-0 flex-col" style={{ gap: POP_SKY_BAND.dateGap }}>
                          <PopShrinkPart part="label" className="pointer-events-none shrink-0">
                            <span
                              aria-hidden
                              className="block whitespace-nowrap text-foreground"
                              // Round 4 G (HOUP-883): Bricolage 800, as the mock's label. Phone twin: POP_LABEL_FACE.
                              style={{ fontFamily: 'var(--font-heading)', fontWeight: 800, letterSpacing: '-0.01em', fontSize: POP_SKY_BAND.labelPx, lineHeight: `${Math.round(POP_SKY_BAND.labelPx * POP_SKY_BAND.labelLineHeight)}px` }}
                            >
                              {allClear ? 'all clear today' : 'to do today'}
                            </span>
                          </PopShrinkPart>
                          <PopShrinkPart part="fade" className="pointer-events-none">
                            <PopHeaderDate now={ctx.now} />
                          </PopShrinkPart>
                        </span>
                      </>
                    )}
                  {!countEnabled && (
                    <PopShrinkPart part="fade" className="pointer-events-none">
                      <PopHeaderDate now={ctx.now} />
                    </PopShrinkPart>
                  )}
                </div>
                {/* HOUP-172: who is on the hook today, one person a line beside the count (it fades as the header folds). */}
                {peopleLine && !allClear && (
                  <PopShrinkPart part="chips" className="shrink-0">
                    {peopleLine}
                  </PopShrinkPart>
                )}
              </div>
            )}
            {/* Round 4 G (HOUP-884): the today bar, one segment per item by state, the card's item in the card's colour.
                Click a segment for its card; hold for the key. A day with nothing left is one full segment. */}
            {countEnabled && (
              <PopShrinkPart part="meter" className="relative z-10" style={{ marginTop: POP_TODAY_BAR.topGap - 12 }}>
                <TodayBar {...bar} link={nowLink} />
              </PopShrinkPart>
            )}
          </>
        )}
        {!popSide && (lede || showSky || skyNote) && (
          <div className="relative z-10 flex items-end justify-between gap-3">
            {/* Graphite's folding head: All clear has no count to fold, so it fades with the date (HOUP-760). */}
            <div className="min-w-0 flex-1">{lede && progress.left === 0 ? <PopShrinkPart part="fade">{lede}</PopShrinkPart> : lede}</div>
            {sky && !numberHead && (
              <SkyBlock
                weather={sky}
                headline={headline}
                open={ribbonOpen}
                onToggle={toggleRibbon}
                canExpand={!wide && ribbon.length > 0}
              />
            )}
            {skyNote && (
              <PopShrinkPart part="fade">
                <SkyNote reason={skyNote} />
              </PopShrinkPart>
            )}
          </div>
        )}
        {!wide && ribbonNode && <PopShrinkPart part="fade">{ribbonNode}</PopShrinkPart>}
        {((peopleLine && !popSide) || streakEnabled) && (
          <PopShrinkPart part="chips" className="relative z-10 flex flex-col gap-2">
            {!popSide && peopleLine}
            {streakEnabled && streakModule?.render?.(ctx)}
          </PopShrinkPart>
        )}
        {!popSide && renderedTips.map((t) => (
          <PopShrinkPart part="fade" key={t.key} className="relative z-10">
            {t.node}
          </PopShrinkPart>
        ))}
        {!popSide && shortcuts.length > 0 && (
          <PopShrinkPart part="fade" className="relative z-10 grid grid-cols-3 gap-2 [&>*]:bg-card/70" aria-label="Shortcuts">
            {shortcuts.map((t) => (
              <Fragment key={t.key}>{t.node}</Fragment>
            ))}
          </PopShrinkPart>
        )}
      </section>
      {bandCols ? (
        <>
          {ribbonNode && <div className="min-w-0 pt-1">{ribbonNode}</div>}
          <div className="flex min-w-0 flex-col gap-3 pt-1">
            {nowNode}
            {beside}
          </div>
        </>
      ) : aside ? (
        <div className="col-span-7 flex min-w-0 flex-col gap-4 pt-1">
          {ribbonNode}
          {nowNode}
        </div>
      ) : null}
      </PopShrinkHeader>
      {!wide && nowNode}
      {/* Round 4 G + tiles A2 (HOUP-885): Budget, Bills and Groceries under the card, equal height; a tap switches
          the list below and the card and the bar stay. */}
      {popSide && shortcuts.length > 0 && (
        <div className="flex items-stretch" style={{ gap: POP_HOME_CHIP.gap, marginTop: POP_HOME_CHIP.topGap - 16 /* the page column's gap-4 */ }} aria-label="Shortcuts">
          {shortcuts.map((t) => (
            // Each its own equal share; a plain tile (Shopper, Setup) fills it like the chips do.
            <div key={t.key} className="flex min-w-0 flex-1 flex-col [&>*]:flex-1 [&>*]:bg-card/70">
              {t.node}
            </div>
          ))}
        </div>
      )}
      <HeroCustomizeSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        config={config}
        onToggle={setModule}
        countdown={countdown}
        onCountdownChange={setCountdown}
        onCountdownFlush={flushCountdown}
      />
    </>
  );
}

/**
 * The foot of a Now card that can't be finished (an event or a viewing),
 * where a to-do has its slide track: where it is and when it ends, then Open
 * and Directions. Native twin: EventCardFooter in apps/mobile's Home screen.
 */
function EventCardFooter({ item, onOpen }: { item: HeroItem; onOpen?: () => void }) {
  const { location, endsAt, travelMode } = heroItemEventDetails(item);
  // A viewing's place is already its title.
  const place = item.appointment ? null : location;
  if (!onOpen && !location) return null;
  const pill =
    'inline-flex h-10 items-center gap-2 rounded-full bg-muted px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <div className="flex flex-col gap-3">
      {(place || endsAt) && (
        <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          {place && <MapPin aria-hidden className="size-4 shrink-0" />}
          <span className="truncate">
            {place}
            {place && endsAt ? ' · ' : ''}
            {endsAt && <span className="tabular-nums">Until {formatTime12h(endsAt)}</span>}
          </span>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {onOpen && (
          <button type="button" onClick={onOpen} className={pill}>
            <ArrowUpRight aria-hidden className="size-4" />
            Open
          </button>
        )}
        {location && (
          <a href={mapsDirectionsUrl(location, travelMode)} target="_blank" rel="noopener noreferrer" className={pill}>
            <Navigation aria-hidden className="size-4" />
            Directions
          </a>
        )}
      </div>
    </div>
  );
}

/** Graphite's bare temperature on the folded bar (the Graphite mock: weight 600, -0.02 em). */
const GRAPHITE_SKY_FACE = { fontFamily: 'inherit', fontWeight: 600, letterSpacing: '-0.02em' } as const;

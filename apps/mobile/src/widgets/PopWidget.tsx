// The home-screen widget in Pop (Guy picked "B, heading font", Dec 5): the
// same parts as TasksWidget (lede, Upcoming feed, Spaces chips) drawn as comic
// stickers. Ink outlines, hard offset shadows, the number on a marker stroke,
// headings in Archivo Black. By day it sits on a pale mint ground with a coral
// shadow; at night (Vapor) on deep purple with the cyan grid and a pink shadow.
//
// The widget library has no box-shadow, so every sticker is an OverlapWidget:
// a shadow block shifted right and down, and the body on top of it.
// Archivo Black is bundled into the APK by the widget config plugin's `fonts`
// (app.config.ts); a build without it falls back to the system font.
import * as React from 'react';
import { FlexWidget, ListWidget, OverlapWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import {
  POP_INK,
  POP_INK_SOFT,
  POP_PAGES,
  VAPOR,
  VAPOR_OPPOSITE,
  formatTime12h,
  meterSegments,
  popMarker,
  popMarkerSvg,
  popTile,
  sectionHue,
  todayISO,
  vaporName,
  widgetFeedGroups,
  widgetRowWhen,
  widgetSections,
  widgetTodayProgress,
  widgetUndoTarget,
  type WidgetSummary,
  type WidgetTaskSnapshotItem,
} from '@homeup/core';
import type { TasksWidgetProps } from './TasksWidget';
import { type WidgetGlyph } from './widget-glyphs';
import {
  OPEN_COSTS_URI,
  OPEN_GROCERIES_URI,
  OPEN_HOME_URI,
  OPEN_TASKS_ADD_URI,
  glyphSvg,
  money,
  openUri,
  rowGlyph,
  toggleTaskData,
} from './widget-parts';

type Hex = `#${string}`;

/** The font file's name without its extension, as the widget plugin copies it into the APK's assets/fonts. */
export const POP_WIDGET_HEADING_FONT = 'ArchivoBlack_400Regular';
const HEADING = POP_WIDGET_HEADING_FONT;

const HOME = POP_PAGES.coral;

export interface PopWidgetPalette {
  night: boolean;
  ground: string;
  /** Vapor's faint grid on the ground, or null by day. */
  grid: string | null;
  ink: string;
  /** The widget's own hard shadow and the feed card's. */
  shadow: string;
  text: string;
  sub: string;
  /** The marker stroke under the lede number. */
  marker: string;
  numberText: string;
  weather: string;
  meterLine: string;
  meterHatch: string;
  meterFill: string;
  add: string;
  dayLabel: string;
  dayLabelText: string;
  list: string;
  listText: string;
  listSub: string;
  divider: string;
  overdue: string;
  toBuy: string;
  budget: string;
}

export function popWidgetPalette(night: boolean): PopWidgetPalette {
  if (night) {
    return {
      night,
      ground: VAPOR.ground,
      grid: '#5ACDF5',
      ink: VAPOR.ink,
      shadow: VAPOR.pink,
      text: VAPOR.text,
      sub: VAPOR.sub,
      marker: VAPOR.lemon,
      numberText: VAPOR.ink,
      weather: VAPOR.cyan,
      meterLine: VAPOR.sub,
      meterHatch: '#FFFFFF',
      meterFill: VAPOR.pink,
      add: VAPOR.pink,
      dayLabel: '#6A2EC4',
      dayLabelText: '#FFFFFF',
      list: VAPOR.panel,
      listText: VAPOR.text,
      listSub: VAPOR.sub,
      divider: VAPOR.divider,
      overdue: VAPOR.lemon,
      toBuy: VAPOR.mint,
      budget: VAPOR.lemon,
    };
  }
  return {
    night,
    ground: '#F1FAF7',
    grid: null,
    ink: POP_INK,
    shadow: HOME.page,
    text: POP_INK,
    sub: POP_INK_SOFT,
    marker: HOME.accent,
    numberText: POP_INK,
    weather: '#FFD6DB',
    meterLine: POP_INK,
    meterHatch: POP_INK,
    meterFill: HOME.page,
    add: HOME.page,
    dayLabel: HOME.accent,
    dayLabelText: POP_INK,
    list: '#FFFFFF',
    listText: POP_INK,
    listSub: POP_INK_SOFT,
    divider: POP_INK,
    overdue: '#D21F3C',
    toBuy: '#A9F0C4',
    budget: '#FFF275',
  };
}

/**
 * A small sticker's hard shadow. Ink by day. At night ink vanishes on the
 * purple ground, so a sticker drops a block in its opposite Vapor colour,
 * as Vapor's tiles do.
 */
function stickerShadow(fill: string, palette: PopWidgetPalette): string {
  return palette.night ? VAPOR[VAPOR_OPPOSITE[vaporName(fill)]] : palette.ink;
}

const WEATHER_GLYPHS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/>',
  rain: '<path d="M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z"/><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>',
  snow: '<path d="M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z"/><path d="M8 18h.01M12 19h.01M16 18h.01"/>',
} as const;

/** The weather sticker's icon for the cached condition (core conditionForWeatherCode keys). */
export function weatherGlyph(iconKey: string): keyof typeof WEATHER_GLYPHS {
  if (iconKey === 'clear' || iconKey === 'partly-cloudy') return 'sun';
  if (iconKey === 'rain' || iconKey === 'showers' || iconKey === 'drizzle' || iconKey === 'thunderstorm') return 'rain';
  if (iconKey.startsWith('snow')) return 'snow';
  return 'cloud';
}

function lineSvg(body: string, color: string, size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

/**
 * A sticker: the body with an ink outline, on a hard shadow shifted right
 * and down. `width`/`height` size the body; the sticker takes the shadow's
 * extra room on top.
 */
function Sticker(props: {
  children?: React.ReactNode;
  fill: string;
  shadow: string;
  outline: string;
  radius: number;
  dx?: number;
  dy?: number;
  border?: number;
  width?: number | 'match_parent' | 'wrap_content';
  height?: number | 'match_parent' | 'wrap_content';
  marginLeft?: number;
  marginRight?: number;
  padding?: { h: number; v: number };
  clickUri?: string;
  label?: string;
}) {
  const { fill, shadow, outline, radius, dx = 3, dy = 3, border = 2, width = 'wrap_content', height = 'wrap_content' } = props;
  const outer = (size: typeof width, extra: number) => (typeof size === 'number' ? size + extra : size);
  return (
    <OverlapWidget
      style={{ width: outer(width, dx), height: outer(height, dy), marginLeft: props.marginLeft, marginRight: props.marginRight }}
      {...(props.clickUri ? { clickAction: 'OPEN_URI', clickActionData: { uri: props.clickUri } } : {})}
    >
      <FlexWidget
        style={{ width: 'match_parent', height: 'match_parent', marginLeft: dx, marginTop: dy, borderRadius: radius, backgroundColor: shadow as Hex }}
      />
      <FlexWidget
        style={{
          width: width === 'wrap_content' ? 'wrap_content' : 'match_parent',
          height: height === 'wrap_content' ? 'wrap_content' : 'match_parent',
          marginRight: dx,
          marginBottom: dy,
          borderRadius: radius,
          borderWidth: border,
          borderColor: outline as Hex,
          backgroundColor: fill as Hex,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: props.padding?.h ?? 0,
          paddingVertical: props.padding?.v ?? 0,
        }}
        accessibilityLabel={props.label}
      >
        {props.children}
      </FlexWidget>
    </OverlapWidget>
  );
}

/**
 * The lede number. By day it sits on its three-stroke marker; at night
 * (audit pick hero B) there is no block: it glows lemon with a hard pink
 * drop, the same as the app's Vapor hero. The box is taller than the font
 * size so the glyph tops are never clipped.
 */
function MarkedNumber(props: { value: string; palette: PopWidgetPalette }) {
  const { value, palette } = props;
  const width = 26 * value.length + 22;
  const height = 58;
  const text = (color: string) => (
    <TextWidget text={value} style={{ fontSize: 44, fontFamily: HEADING, color: color as Hex, letterSpacing: -0.6 }} />
  );
  if (palette.night) {
    return (
      <OverlapWidget style={{ width, height }}>
        <FlexWidget style={{ width: 'match_parent', height: 'match_parent', alignItems: 'center', justifyContent: 'center', paddingLeft: 6, paddingTop: 6 }}>
          {text(VAPOR.pink)}
        </FlexWidget>
        <FlexWidget style={{ width: 'match_parent', height: 'match_parent', alignItems: 'center', justifyContent: 'center' }}>
          {text(VAPOR.lemon)}
        </FlexWidget>
      </OverlapWidget>
    );
  }
  const marker = popMarker(value.length * 7 + 3, 3, 40);
  return (
    <OverlapWidget style={{ width, height }}>
      <SvgWidget svg={popMarkerSvg(marker, palette.marker, 1)} style={{ width, height }} />
      <FlexWidget style={{ width: 'match_parent', height: 'match_parent', alignItems: 'center', justifyContent: 'center' }}>
        {text(palette.numberText)}
      </FlexWidget>
    </OverlapWidget>
  );
}

/** Ten outlined segments: hatched while left, filled once done. */
function Meter(props: { filled: number; count: number; palette: PopWidgetPalette }) {
  const { filled, count, palette } = props;
  const hatch = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="12" viewBox="0 0 80 12"><g stroke="${palette.meterHatch}" stroke-opacity="0.55" stroke-width="2">${Array.from(
    { length: 18 },
    (_, i) => `<path d="M${i * 5 - 4} 12 L${i * 5 + 8} 0"/>`,
  ).join('')}</g></svg>`;
  return (
    <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', marginTop: 8 }}>
      {Array.from({ length: count }, (_, i) => (
        <FlexWidget key={i} style={{ flex: 1, height: 10, marginLeft: i === 0 ? 0 : 5 }}>
          <OverlapWidget
            style={{
              width: 'match_parent',
              height: 'match_parent',
              borderRadius: 5,
              borderWidth: 2,
              borderColor: palette.meterLine as Hex,
              backgroundColor: (i < filled ? palette.meterFill : '#00000000') as Hex,
              overflow: 'hidden',
            }}
          >
            {i >= filled && <SvgWidget svg={hatch} style={{ width: 80, height: 12 }} />}
          </OverlapWidget>
        </FlexWidget>
      ))}
    </FlexWidget>
  );
}

function Lede(props: { items: WidgetTaskSnapshotItem[]; today: string; summary: WidgetSummary; showCount: boolean; palette: PopWidgetPalette }) {
  const { items, today, summary, showCount, palette } = props;
  const progress = widgetTodayProgress(items, today);
  const meter = meterSegments(progress.done, progress.total);
  const weather = summary.weather;
  return (
    <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        <FlexWidget style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
          {showCount &&
            (progress.left === 0 ? (
              <FlexWidget style={{ flexDirection: 'column' }}>
                <TextWidget text="All clear" style={{ fontSize: 26, fontFamily: HEADING, color: palette.text as Hex }} />
                <TextWidget
                  text={progress.done > 0 ? `${progress.done} done today` : 'Nothing on today'}
                  style={{ fontSize: 13, color: palette.sub as Hex, marginTop: 1 }}
                />
              </FlexWidget>
            ) : (
              <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
                <MarkedNumber value={String(progress.left)} palette={palette} />
                <TextWidget
                  text="to do today"
                  style={{ fontSize: 14.5, color: palette.text as Hex, marginLeft: 8 }}
                />
              </FlexWidget>
            ))}
        </FlexWidget>
        {weather && (
          <Sticker
            fill={palette.weather}
            shadow={stickerShadow(palette.weather, palette)}
            outline={palette.ink}
            radius={18}
            padding={{ h: 10, v: 5 }}
            marginLeft={8}
            label={weather.stale ? `Last known ${Math.round(weather.tempC)} degrees` : `${weather.condition}, ${Math.round(weather.tempC)} degrees`}
          >
            <SvgWidget svg={lineSvg(WEATHER_GLYPHS[weatherGlyph(weather.iconKey)], POP_INK, 16)} style={{ width: 16, height: 16 }} />
            <TextWidget
              text={`${Math.round(weather.tempC)}°`}
              style={{ fontSize: 15, fontFamily: HEADING, color: POP_INK, marginLeft: 5 }}
            />
          </Sticker>
        )}
      </FlexWidget>
      {showCount && progress.left > 0 && meter.count > 0 && <Meter filled={meter.filled} count={meter.count} palette={palette} />}
    </FlexWidget>
  );
}

function FeedHeading(props: { count: number; canAdd: boolean; palette: PopWidgetPalette }) {
  const { count, canAdd, palette } = props;
  return (
    <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', marginTop: 12 }}>
      <FlexWidget
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
        clickAction="OPEN_URI"
        clickActionData={{ uri: OPEN_HOME_URI }}
      >
        <TextWidget text="Upcoming" style={{ fontSize: 20, fontFamily: HEADING, color: palette.text as Hex }} />
        <TextWidget text={String(count)} style={{ fontSize: 14, color: palette.sub as Hex, marginLeft: 8 }} />
      </FlexWidget>
      {canAdd && (
        <Sticker
          fill={palette.add}
          shadow={stickerShadow(palette.add, palette)}
          outline={palette.ink}
          radius={17}
          width={34}
          height={34}
          clickUri={OPEN_TASKS_ADD_URI}
          label="Add a task"
        >
          <SvgWidget svg={glyphSvg('plus', POP_INK, 18)} style={{ width: 18, height: 18 }} />
        </Sticker>
      )}
    </FlexWidget>
  );
}

/** The day label: a small tilted marker label (lime by day, deep violet at night). */
function DayHeader(props: { label: string; first: boolean; palette: PopWidgetPalette }) {
  const { label, first, palette } = props;
  return (
    <FlexWidget style={{ width: 'match_parent', paddingTop: first ? 4 : 12, paddingBottom: 7, paddingLeft: 2 }}>
      <FlexWidget style={{ backgroundColor: palette.dayLabel as Hex, paddingHorizontal: 8, paddingVertical: 2, rotation: -1.5 }}>
        <TextWidget
          text={label.toUpperCase()}
          style={{ fontSize: 10.5, fontFamily: HEADING, letterSpacing: 0.9, color: palette.dayLabelText as Hex }}
        />
      </FlexWidget>
    </FlexWidget>
  );
}

function UndoLine(props: { item: WidgetTaskSnapshotItem; palette: PopWidgetPalette }) {
  const { item, palette } = props;
  return (
    <FlexWidget
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        width: 'match_parent',
        backgroundColor: palette.list as Hex,
        borderWidth: 2,
        borderColor: palette.ink as Hex,
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 7,
        marginTop: 8,
      }}
      clickAction="TOGGLE_TASK"
      clickActionData={toggleTaskData(item)}
      accessibilityLabel={`${item.done ? 'Finished' : 'Reopened'} ${item.title}, tap to undo`}
    >
      <FlexWidget style={{ flex: 1 }}>
        <TextWidget
          text={`${item.done ? 'Finished' : 'Reopened'} ${item.title}`}
          truncate="END"
          maxLines={1}
          style={{ fontSize: 12.5, color: palette.listText as Hex }}
        />
      </FlexWidget>
      <TextWidget text="Undo" style={{ fontSize: 13, fontFamily: HEADING, color: palette.listText as Hex, marginLeft: 10 }} />
    </FlexWidget>
  );
}

/** The round ink checkbox: a ring that finishes the task, a filled ring that reopens it. */
function TickCircle(props: { item: WidgetTaskSnapshotItem; palette: PopWidgetPalette }) {
  const { item, palette } = props;
  const ring = palette.listText;
  return (
    <FlexWidget
      style={{ paddingLeft: 10, paddingRight: 2, paddingVertical: 4 }}
      clickAction="TOGGLE_TASK"
      clickActionData={toggleTaskData(item)}
      accessibilityLabel={item.done ? `Reopen ${item.title}` : `Finish ${item.title}`}
    >
      {item.done ? (
        <FlexWidget
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            borderWidth: 2.5,
            borderColor: palette.ink as Hex,
            backgroundColor: palette.marker as Hex,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <SvgWidget svg={glyphSvg('check', POP_INK, 14)} style={{ width: 14, height: 14 }} />
        </FlexWidget>
      ) : (
        <FlexWidget
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            borderWidth: 2.5,
            borderStyle: item.assigned ? 'solid' : 'dashed',
            borderColor: ring as Hex,
          }}
        />
      )}
    </FlexWidget>
  );
}

/** A section's blob tile: its Pop tile colour, ink outline, a small ink shadow. */
function Tile(props: { section: string; glyph: WidgetGlyph; size: number; palette: PopWidgetPalette }) {
  const { section, glyph, size, palette } = props;
  const tile = popTile(sectionHue(section), palette.night);
  const icon = Math.round(size * 0.52);
  return (
    <Sticker fill={tile.tile} shadow={palette.night ? tile.cardShadow : palette.ink} outline={palette.ink} radius={Math.round(size / 2)} width={size} height={size} dx={2} dy={2}>
      <SvgWidget svg={glyphSvg(glyph, tile.glyph, icon)} style={{ width: icon, height: icon }} />
    </Sticker>
  );
}

const CARD_SHADOW = 4;

/**
 * One row of a day's card. The launcher draws each row as its own picture,
 * so the card's outline and hard shadow are pieced together row by row: the
 * first row carries the top edge, the last the bottom edge and the shadow
 * under it, and every row the sides and the shadow on the right.
 */
function FeedRow(props: { item: WidgetTaskSnapshotItem; today: string; first: boolean; last: boolean; palette: PopWidgetPalette }) {
  const { item, today, first, last, palette } = props;
  const when = widgetRowWhen(item, today);
  const whenText = when ? (when.kind === 'overdue' ? when.text : formatTime12h(when.time)) : null;
  const overdue = when?.kind === 'overdue' && !item.done;
  const uri = openUri(item.openPath ?? (item.toggleable ? `/tasks?focus=${encodeURIComponent(item.id)}` : null));
  const radius = 18;
  const top = { borderTopLeftRadius: first ? radius : 0, borderTopRightRadius: first ? radius : 0 };
  const bottom = { borderBottomLeftRadius: last ? radius : 0, borderBottomRightRadius: last ? radius : 0 };

  return (
    <OverlapWidget style={{ width: 'match_parent' }} clickAction="OPEN_URI" clickActionData={{ uri }}>
      <FlexWidget
        style={{
          width: 'match_parent',
          height: 'match_parent',
          marginLeft: CARD_SHADOW,
          marginTop: first ? CARD_SHADOW + 1 : 0,
          backgroundColor: palette.shadow as Hex,
          ...top,
          ...bottom,
        }}
      />
      <FlexWidget
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          width: 'match_parent',
          marginRight: CARD_SHADOW,
          marginBottom: last ? CARD_SHADOW + 1 : 0,
          backgroundColor: palette.list as Hex,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderLeftWidth: 2.5,
          borderRightWidth: 2.5,
          borderLeftColor: palette.ink as Hex,
          borderRightColor: palette.ink as Hex,
          borderTopWidth: first ? 2.5 : 2,
          borderTopColor: (first ? palette.ink : palette.divider) as Hex,
          borderBottomWidth: last ? 2.5 : 0,
          borderBottomColor: palette.ink as Hex,
          ...top,
          ...bottom,
        }}
        accessibilityLabel={item.title}
      >
        <Tile section={item.section} glyph={rowGlyph(item)} size={34} palette={palette} />
        <FlexWidget style={{ flex: 1, flexDirection: 'column', marginLeft: 11 }}>
          <TextWidget
            text={item.title}
            truncate="END"
            maxLines={1}
            style={{ fontSize: 14.5, fontWeight: '700', color: (item.done ? palette.listSub : palette.listText) as Hex }}
          />
          <FlexWidget style={{ flexDirection: 'row', marginTop: 1 }}>
            {item.done && <TextWidget text="Done" style={{ fontSize: 12, color: palette.listSub as Hex }} />}
            {!item.done && whenText && (
              <TextWidget
                text={whenText}
                style={{ fontSize: 12, fontWeight: overdue ? '700' : 'normal', color: (overdue ? palette.overdue : palette.listSub) as Hex }}
              />
            )}
            {!item.done && (
              <TextWidget
                text={whenText ? ` · ${item.sourceLabel}` : item.sourceLabel}
                truncate="END"
                maxLines={1}
                style={{ fontSize: 12, color: palette.listSub as Hex }}
              />
            )}
          </FlexWidget>
        </FlexWidget>
        {item.toggleable && <TickCircle item={item} palette={palette} />}
      </FlexWidget>
    </OverlapWidget>
  );
}

function Feed(props: { items: WidgetTaskSnapshotItem[]; today: string; palette: PopWidgetPalette }) {
  const { items, today, palette } = props;
  const children: React.ReactElement[] = [];
  widgetFeedGroups(items, today).forEach((group, g) => {
    children.push(<DayHeader key={`h-${group.key}`} label={group.label} first={g === 0} palette={palette} />);
    group.items.forEach((item, i) => {
      children.push(
        <FeedRow key={item.id} item={item} today={today} first={i === 0} last={i === group.items.length - 1} palette={palette} />,
      );
    });
  });
  return (
    <FlexWidget style={{ flex: 1, width: 'match_parent', marginTop: 6 }}>
      <ListWidget style={{ height: 'match_parent', width: 'match_parent' }}>{children}</ListWidget>
    </FlexWidget>
  );
}

function SpaceChip(props: {
  glyph: WidgetGlyph;
  text: string;
  fill: string;
  uri: string;
  palette: PopWidgetPalette;
  meter?: number;
}) {
  const { glyph, text, fill, uri, palette, meter } = props;
  return (
    <Sticker fill={fill} shadow={stickerShadow(fill, palette)} outline={palette.ink} radius={18} padding={{ h: 10, v: 6 }} marginRight={8} clickUri={uri}>
      <SvgWidget svg={glyphSvg(glyph, POP_INK, 16)} style={{ width: 16, height: 16 }} />
      <TextWidget text={text} maxLines={1} truncate="END" style={{ fontSize: 13, fontWeight: '700', color: POP_INK, marginLeft: 6 }} />
      {meter !== undefined && (
        <FlexWidget style={{ height: 9, width: 34, borderRadius: 5, borderWidth: 2, borderColor: POP_INK, marginLeft: 7 }}>
          <FlexWidget style={{ height: 5, width: Math.max(2, Math.round(meter * 30)), backgroundColor: POP_INK }} />
        </FlexWidget>
      )}
    </Sticker>
  );
}

/**
 * The budget chip's words. "$806 of $9,000" when it is short; long amounts
 * (which cut off on a 3-column widget) say what is left instead, and the
 * bar still shows how much is spent.
 */
export function budgetChipText(budget: NonNullable<WidgetSummary['budget']>): string {
  const full = `${money(budget.spentCents, budget.currencySymbol)} of ${money(budget.budgetCents, budget.currencySymbol)}`;
  if (full.length <= 14) return full;
  const left = budget.budgetCents - budget.spentCents;
  return left >= 0 ? `${money(left, budget.currencySymbol)} left` : `${money(-left, budget.currencySymbol)} over`;
}

export function PopTasksWidget(props: TasksWidgetProps & { night: boolean }) {
  const { items, summary, night } = props;
  const palette = popWidgetPalette(night);
  const today = todayISO();
  const sections = widgetSections(summary, items.length);
  const budget = sections.costs ? summary.budget : null;
  const openCount = items.filter((i) => !i.done).length;
  const showLede = sections.taskCounts || !!summary.weather;
  const showSpaces = sections.toBuyCount || !!budget;
  const undo = sections.tasks ? widgetUndoTarget(summary, items) : null;
  const grid = palette.grid
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><g stroke="${palette.grid}" stroke-opacity="0.13" stroke-width="1.5">${Array.from(
        { length: 21 },
        (_, i) => `<path d="M${i * 30} 0V600M0 ${i * 30}H600"/>`,
      ).join('')}</g></svg>`
    : null;

  return (
    <OverlapWidget style={{ height: 'match_parent', width: 'match_parent' }} clickAction="OPEN_URI" clickActionData={{ uri: OPEN_HOME_URI }}>
      <FlexWidget
        style={{ width: 'match_parent', height: 'match_parent', marginLeft: 6, marginTop: 7, borderRadius: 26, backgroundColor: palette.shadow as Hex }}
      />
      <OverlapWidget
        style={{
          width: 'match_parent',
          height: 'match_parent',
          marginRight: 6,
          marginBottom: 7,
          borderRadius: 26,
          borderWidth: 2.5,
          borderColor: palette.ink as Hex,
          backgroundColor: palette.ground as Hex,
          overflow: 'hidden',
        }}
      >
        {grid && <SvgWidget svg={grid} style={{ width: 600, height: 600 }} />}
        <FlexWidget
          style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12 }}
          accessibilityLabel="Rooftap, upcoming"
        >
          {showLede && <Lede items={items} today={today} summary={summary} showCount={sections.taskCounts} palette={palette} />}

          {sections.tasks && <FeedHeading count={openCount} canAdd={sections.tasks === 'tasks'} palette={palette} />}
          {undo && <UndoLine item={undo} palette={palette} />}
          {sections.tasks &&
            (items.length === 0 ? (
              <FlexWidget style={{ flex: 1, width: 'match_parent', marginTop: 8 }}>
                <TextWidget text="Nothing on the agenda." style={{ fontSize: 13, color: palette.sub as Hex }} />
              </FlexWidget>
            ) : (
              <Feed items={items} today={today} palette={palette} />
            ))}

          {sections.nothingToShow && (
            <FlexWidget style={{ flex: 1, width: 'match_parent' }}>
              <TextWidget text="Nothing to show here. Tasks and Groceries are off." style={{ fontSize: 13, color: palette.sub as Hex }} />
            </FlexWidget>
          )}

          {showSpaces && (
            <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', marginTop: 10 }}>
              {sections.toBuyCount && (
                <SpaceChip
                  glyph="shopping-cart"
                  text={summary.toBuyCount > 0 ? `${summary.toBuyCount} to buy` : 'Nothing to buy'}
                  fill={palette.toBuy}
                  uri={OPEN_GROCERIES_URI}
                  palette={palette}
                />
              )}
              {budget && (
                <SpaceChip
                  glyph="wallet"
                  text={budgetChipText(budget)}
                  fill={palette.budget}
                  uri={OPEN_COSTS_URI}
                  palette={palette}
                  meter={budget.budgetCents > 0 ? Math.min(1, budget.spentCents / budget.budgetCents) : 0}
                />
              )}
            </FlexWidget>
          )}
        </FlexWidget>
      </OverlapWidget>
    </OverlapWidget>
  );
}

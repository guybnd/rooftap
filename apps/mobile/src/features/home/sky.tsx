// Hearth v2 (Pulse): Home's weather, beside the Hero — native twin of
// apps/web/src/app/home/sky.tsx. The sky block sits in the top right next to
// the count and opens the day ribbon under it: the next 12 hours as a
// rain-chance area under a temperature line, the current hour marked, a dot where a timed item falls
// and a sun line at sunset. Whether the ribbon is open is remembered per
// device (a local pref, core local-prefs.ts).
// Columns and the headline come from core (buildDayRibbon, skyHeadline).
//
// The rain area wears the sky section hue: the one place weather data shows a
// colour, signed off with the day ribbon design.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { ChevronDown, CloudOff, MapPin, Settings } from 'lucide-react-native';
import Svg, { Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { POP_FACE, PopMarker, PopPressable, PopShrinkBandChrome, PopShrinkPart, PopSkyFold, Text, haptics, stickerStyle, useSketchSmall, useThemeMaterial, cn, usePopInk, usePopPage } from '@homeup/ui';
import { POP_HEADER_BAND, POP_INK, POP_SKY_BAND, VAPOR, isSkyDark, popSkyName, popSkyWash, hueSchemeTone, hueSwatch, describeDayRibbon, smoothPath, displayLocale, type RibbonHour, type WeatherData } from '@homeup/core';
import type { LucideIcon } from 'lucide-react-native';
import { iconAndLabelForCode } from './weather-icons';
import { migrateFromSecureStore, writeLocalPref } from '@/lib/local-prefs';

/** Whether the day ribbon is open on this device. Starts collapsed. */
export function useSkyRibbonOpen(): [boolean, () => void] {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    let cancelled = false;
    migrateFromSecureStore('home.skyRibbonOpen')
      .then((stored) => {
        if (!cancelled && stored === '1') setOpen(true);
      })
      .catch(() => {
        // Unreadable: the ribbon just starts collapsed.
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const toggle = React.useCallback(() => {
    haptics.tick();
    setOpen((prev) => {
      const next = !prev;
      writeLocalPref('home.skyRibbonOpen', next ? '1' : '0');
      return next;
    });
  }, []);
  return [open, toggle];
}

/** Pop: the weather card is a white Pop card with the page-colour shadow; other themes keep the soft card. */
function usePopSkyCard() {
  const material = useThemeMaterial();
  const small = useSketchSmall();
  return material.pop ? small : undefined;
}

export function SkyBlock({
  weather,
  headline,
  open,
  onToggle,
  canExpand,
}: {
  weather: WeatherData;
  headline: string;
  open: boolean;
  onToggle: () => void;
  /** False when the payload has no hourly series to show. */
  canExpand: boolean;
}) {
  const popCard = usePopSkyCard();
  const { Icon, label } = iconAndLabelForCode(weather.weatherCode);
  const temp = Math.round(weather.tempC);
  const content = (
    <>
      <View className="flex-row items-center gap-2">
        <Icon size={20} className="text-warning" />
        <Text
          className="font-heading text-foreground"
          style={{ fontSize: 34, lineHeight: 36, fontWeight: '600', letterSpacing: -1, fontVariant: ['tabular-nums'] }}
        >
          {temp}°
        </Text>
      </View>
      <Text className="text-caption font-medium text-foreground">{headline}</Text>
      <View className="flex-row items-center gap-1">
        <Text className="font-mono text-[11px] text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
          {Math.round(weather.highC)}° / {Math.round(weather.lowC)}°
        </Text>
        {canExpand && (
          <ChevronDown size={14} className="text-muted-foreground" style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
        )}
      </View>
    </>
  );
  const className = 'min-w-[124px] shrink-0 items-end gap-1 rounded-[20px] bg-card/70 px-3.5 py-3';
  if (!canExpand) {
    return (
      <View className={className} style={popCard} accessible accessibilityLabel={`${temp} degrees, ${label}. ${headline}`}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${temp} degrees, ${label}. ${headline}`}
      accessibilityHint={open ? 'Hides the hourly forecast' : 'Shows the hourly forecast'}
      className={cn(className, 'active:bg-card')}
      style={popCard}
    >
      {content}
    </Pressable>
  );
}

/**
 * Pop Home header (Guy's pick B with fold F1, Dec 11, HOUP-842; round 4 top A + "Soft", HOUP-883): the weather and
 * the tips in one row on a pale wash of the sky colour, at the top of the header, with the settings button beside
 * it. As the header folds, the weather travels to the bar's right end and becomes its bare temperature with the next
 * hours' chart (PopSkyFold), the band closes around it and fades, and the condition, the tips and the button fade
 * first. Tapping the band opens the hourly ribbon. Web twin: apps/web/src/app/home/sky.tsx.
 */
export function PopSkyBand({
  weather,
  headline,
  tips,
  open,
  onToggle,
  canExpand,
  now,
  onSettings,
}: {
  /** Left out when the Weather tile is off but a tip is on: the band then holds the tips alone and fades as the header folds. */
  weather?: WeatherData;
  headline?: string;
  tips: { key: string; Icon: LucideIcon; tag: string }[];
  open: boolean;
  onToggle: () => void;
  canExpand: boolean;
  now: Date;
  /** The settings button beside the band (Customize summary). */
  onSettings?: () => void;
}) {
  const page = usePopPage();
  const B = POP_SKY_BAND;
  const G = B.gear;
  // Soft (round 4): no outline and no drop; at night the wash is dark, so the words take the ground's text colour.
  const ink = page.night ? VAPOR.text : POP_INK;
  const sky = weather ? iconAndLabelForCode(weather.weatherCode) : null;
  const temp = weather ? Math.round(weather.tempC) : 0;
  const fill = popSkyWash(weather ? popSkyName(weather.weatherCode, isSkyDark(weather.sunset, now)) : 'sun', page.night);
  const press = canExpand && !!weather;
  const box = { backgroundColor: fill, borderRadius: B.radius } as const;
  const words = [weather && sky ? `${temp} degrees, ${sky.label}. ${headline ?? ''}` : '', tips.map((t) => t.tag).join(', ')].filter(Boolean).join('. ');
  const Icon = sky?.Icon;
  // Neither weather nor a tip: the button keeps its place at the row's end.
  const bare = !weather && tips.length === 0;
  const [pressed, setPressed] = React.useState(false);
  return (
    <View className="flex-row items-stretch" style={{ gap: G.gap }}>
    {bare ? <View className="flex-1" /> : (
    <View className="min-w-0 flex-1 justify-center" style={{ paddingHorizontal: B.pad.x, paddingVertical: B.pad.y }}>
      <PopShrinkBandChrome>
        {press ? (
          <Pressable
            onPress={onToggle}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={words}
            accessibilityHint={open ? 'Hides the hourly forecast' : 'Shows the hourly forecast'}
            onPressIn={() => setPressed(true)}
            onPressOut={() => setPressed(false)}
            // A plain style array: a style function on Pressable is dropped here, which left the band with no fill.
            style={[box, BAND_FILL, pressed && BAND_PRESSED]}
          />
        ) : (
          <View style={[box, BAND_FILL]} accessible accessibilityLabel={words} />
        )}
      </PopShrinkBandChrome>
      {/* The band's own label reads all of this, so it is hidden from screen readers here. */}
      <View
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        className="flex-row items-center"
        style={{ columnGap: B.gap }}
      >
        {weather && Icon && (
          <PopShrinkPart part="bandSky">
            {/* Folded, the bare temperature sits on the bar's ground, not on the band: at night it takes the ground's text colour. */}
            <PopSkyFold Icon={Icon} tempC={weather.tempC} hours={weather.ahead} ink={ink} faceStyle={POP_FACE} endScale={POP_HEADER_BAND.skyScale}>
              <View className="flex-row items-center" style={{ gap: B.tempGap }}>
                <Icon size={B.iconPx} color={ink} />
                <Text style={[POP_FACE, { fontSize: B.tempPx, lineHeight: B.tempPx, color: ink, fontVariant: ['tabular-nums'] }]}>{temp}°</Text>
              </View>
            </PopSkyFold>
          </PopShrinkPart>
        )}
        <PopShrinkPart part="bandText" className="min-w-0 shrink flex-row items-center overflow-hidden" style={{ columnGap: B.gap }}>
          {weather && !!headline && (
            <Text numberOfLines={1} className="shrink font-semibold" style={{ fontSize: B.conditionPx, color: ink }}>
              {headline}
            </Text>
          )}
          {weather && tips.length > 0 && <View style={{ width: B.divider.width, alignSelf: 'stretch', backgroundColor: ink, opacity: B.divider.opacity }} />}
          {tips.map((tip) => (
            <View key={tip.key} className="min-w-0 shrink flex-row items-center" style={{ gap: B.tipGap }}>
              <tip.Icon size={B.tipIconPx} color={ink} strokeWidth={2.3} />
              <Text numberOfLines={1} className="shrink font-semibold" style={{ fontSize: B.tipPx, color: ink }}>
                {tip.tag}
              </Text>
            </View>
          ))}
        </PopShrinkPart>
      </View>
    </View>
    )}
    {onSettings && (
      <PopShrinkPart part="fade" className="shrink-0">
        {/* A small white sticker; it sinks onto its drop while pressed (Hearth 8.2). */}
        <PopPressable
          onPress={onSettings}
          accessibilityRole="button"
          accessibilityLabel="Customize summary"
          hitSlop={4}
          className="items-center justify-center"
          // At night it is a quiet panel square, so the dark page keeps one bright block (Vapor rule).
          style={[
            { width: G.px, height: G.px },
            page.night
              ? { backgroundColor: VAPOR.panel, borderRadius: G.radius }
              : stickerStyle({ fill: '#fff', line: G.line, ink: POP_INK, dropColor: POP_INK, drop: G.drop, shape: G.radius }, false),
          ]}
        >
          <Settings size={G.iconPx} color={page.night ? VAPOR.sub : POP_INK} />
        </PopPressable>
      </PopShrinkPart>
    )}
    </View>
  );
}

/** The date under "to do today" in the Pop header (round 4 top A, HOUP-883): "Fri, Dec 11". Web twin: app/home/sky.tsx. */
export function PopHeaderDate({ now }: { now: Date }) {
  const page = usePopPage();
  const B = POP_SKY_BAND;
  return (
    <Text className="font-semibold" style={{ fontSize: B.datePx, color: page.night ? VAPOR.text : B.dateInk, opacity: page.night ? 0.8 : 1 }}>
      {now.toLocaleDateString(displayLocale('us'), { weekday: 'short', month: 'short', day: 'numeric' })}
    </Text>
  );
}

const BAND_FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
const BAND_PRESSED = { opacity: 0.8 } as const;

// The ribbon is one small chart, as on web (Guy, 2026-10-22: the old rounded
// bars read as blobs): rain chance as a soft area rising from the floor, the
// temperature as a thin line over it, each hour a column of the same width so
// the labels and marks above and below line up with the chart. Tapping an
// hour reads it out above the chart; tapping it again clears it.
const CHART_H = 44;
/** The temperature line keeps to the top band; rain fills up from the floor. */
const TEMP_TOP = 6;
const TEMP_BOTTOM = 20;
const RAIN_MAX = CHART_H - 6;

export function DayRibbon({ hours }: { hours: RibbonHour[] }) {
  const material = useThemeMaterial();
  if (material.pop) return <StickerRibbon hours={hours} />;
  return <LineRibbon hours={hours} />;
}

const STICKER_ROW_H = 92;
const STICKER_H = 34;

/**
 * Pop (Guy picked "Sticker chips", Dec 5): six temperature stickers, one
 * every second hour from Now, each set higher or lower by its temperature
 * and joined by a dotted ink line, so the row still reads as a curve. Now
 * is the page accent and tilts; rainy hours are pale blue; the rest wear
 * the page's tint. Tap a sticker for that hour.
 */
function StickerRibbon({ hours }: { hours: RibbonHour[] }) {
  const page = usePopPage();
  const ink = usePopInk();
  const [width, setWidth] = React.useState(0);
  const [picked, setPicked] = React.useState<number | null>(null);
  const shown = hours.filter((_, i) => i % 2 === 0).slice(0, 6);
  const col = shown.length > 0 ? width / shown.length : 0;
  const temps = shown.map((h) => h.tempC).filter((t): t is number => t !== null);
  const lo = Math.min(...temps);
  const hi = Math.max(...temps);
  const top = (t: number | null) => (t === null || hi === lo ? (STICKER_ROW_H - STICKER_H) / 2 : (1 - (t - lo) / (hi - lo)) * (STICKER_ROW_H - STICKER_H - 4) + 2);
  const centers = shown.map((h, i): [number, number] => [(i + 0.5) * col, top(h.tempC) + STICKER_H / 2]);
  const at = picked != null ? shown[picked] : null;
  const fill = (h: RibbonHour) =>
    page.night
      ? h.isNow ? VAPOR.pink : h.rainLikely ? VAPOR.lavender : VAPOR.cyan
      : h.isNow ? page.accent : h.rainLikely ? '#BFE3FF' : page.tints.buttonFill;
  return (
    <View>
      <View className="mb-2 h-5 flex-row items-center justify-between" accessibilityLiveRegion="polite">
        {at ? (
          <View className="flex-row items-center gap-1.5">
            <HourReadout hour={at} rainColor={ink} />
          </View>
        ) : (
          <View className="self-start px-1.5">
            <PopMarker color={page.night ? VAPOR.pink : page.accent} seed={12} solid inset={{ top: -1, bottom: -1, left: -3, right: -3 }} />
            <Text className="text-[12px] font-bold" style={{ color: ink }}>Next 12 hours</Text>
          </View>
        )}
        <Text className="text-[11px] text-muted-foreground">Tap a sticker for the hour</Text>
      </View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessible accessibilityLabel={describeDayRibbon(hours)} style={{ height: STICKER_ROW_H }}>
        {width > 0 && centers.length > 1 && (
          <Svg width={width} height={STICKER_ROW_H} style={{ position: 'absolute' }}>
            <Path d={centers.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ')} stroke={page.night ? '#EADCFF' : ink} strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round" fill="none" />
          </Svg>
        )}
        {width > 0 &&
          shown.map((h, i) => {
            const condition = h.weatherCode !== null ? iconAndLabelForCode(h.weatherCode) : null;
            const Icon = condition?.Icon;
            return (
              <Pressable
                key={h.key}
                onPress={() => {
                  haptics.tick();
                  setPicked((p) => (p === i ? null : i));
                }}
                accessibilityRole="button"
                accessibilityLabel={hourSentence(h)}
                accessibilityState={{ selected: picked === i }}
                hitSlop={6}
                style={{
                  position: 'absolute',
                  top: top(h.tempC),
                  left: (i + 0.5) * col - Math.min(col - 6, 62) / 2,
                  width: Math.min(col - 6, 62),
                  height: STICKER_H,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 3,
                  ...stickerStyle({ fill: fill(h), line: 2, ink, drop: picked === i ? [1, 1] : 's' }, page.night),
                  transform: h.isNow ? [{ rotate: '-5deg' }] : picked === i ? [{ translateY: 2 }] : [],
                }}
              >
                {Icon ? <Icon size={13} color={ink} strokeWidth={2.4} /> : null}
                <Text style={[POP_FACE, { fontSize: 13, color: ink }]}>{h.tempC === null ? '–' : `${h.tempC}°`}</Text>
              </Pressable>
            );
          })}
      </View>
      <View className="mt-1 flex-row">
        {shown.map((h) => (
          <Text key={h.key} className="flex-1 text-center text-[11px] font-bold" style={{ color: page.night ? '#FFFFFF' : ink }}>
            {h.dayStart ?? h.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

function LineRibbon({ hours }: { hours: RibbonHour[] }) {
  const material = useThemeMaterial();
  const hue = hueSwatch('sky', material.scheme);
  const dark = hueSchemeTone(material.scheme) === 'dark';
  const [width, setWidth] = React.useState(0);
  const [picked, setPicked] = React.useState<number | null>(null);
  const col = hours.length > 0 ? width / hours.length : 0;
  const xs = hours.map((_, i) => (i + 0.5) * col);
  const temps = hours.map((h) => h.tempC).filter((t): t is number => t !== null);
  const lo = Math.min(...temps);
  const hi = Math.max(...temps);
  const tempY = (t: number) => (hi === lo ? (TEMP_TOP + TEMP_BOTTOM) / 2 : TEMP_BOTTOM - ((t - lo) / (hi - lo)) * (TEMP_BOTTOM - TEMP_TOP));
  const tempPoints = hours.flatMap((h, i): [number, number][] => (h.tempC === null ? [] : [[xs[i], tempY(h.tempC)]]));
  const rainPoints = hours.map((h, i): [number, number] => [xs[i], CHART_H - (h.precipitationProbability / 100) * RAIN_MAX]);
  const rainLine =
    rainPoints.length > 0 ? smoothPath([[0, rainPoints[0][1]], ...rainPoints, [width, rainPoints[rainPoints.length - 1][1]]]) : '';
  const rainArea = `${rainLine} L${width},${CHART_H} L0,${CHART_H} Z`;
  const anyRain = hours.some((h) => h.precipitationProbability > 0);
  const at = picked != null ? hours[picked] : null;
  const pick = (i: number) => {
    haptics.tick();
    setPicked((p) => (p === i ? null : i));
  };

  return (
    <View>
      <View className="mb-1.5 h-4 flex-row items-center gap-1.5" accessibilityLiveRegion="polite">
        {at ? <HourReadout hour={at} rainColor={hue.glyph} /> : <RibbonKey rain={anyRain} rainColor={hue.glow} />}
      </View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessible accessibilityLabel={describeDayRibbon(hours)}>
        <View className="flex-row">
          {hours.map((h) => (
            <Text key={h.key} className="h-3.5 flex-1 text-center font-mono text-[10px] leading-3 text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
              {h.showTemp ? `${h.tempC}°` : ''}
            </Text>
          ))}
        </View>
        <View style={{ height: CHART_H }}>
          {width > 0 && (
            <>
              {/* Now: a hairline through the first hour. */}
              <View className="absolute bottom-0 top-0 w-px bg-primary/70" style={{ left: xs[0] }} />
              {/* The picked hour: a soft column behind the chart. */}
              {picked != null && <View className="absolute bottom-0 top-0 rounded-md bg-foreground/[0.07]" style={{ left: picked * col, width: col }} />}
              <Svg width={width} height={CHART_H}>
                <Defs>
                  <LinearGradient id="ribbon-rain" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={hue.glow} stopOpacity={0.55} />
                    <Stop offset="1" stopColor={hue.glow} stopOpacity={0.08} />
                  </LinearGradient>
                </Defs>
                <Line x1={0} x2={width} y1={CHART_H - 0.5} y2={CHART_H - 0.5} stroke={dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'} strokeWidth={1} />
                {anyRain && (
                  <>
                    <Path d={rainArea} fill="url(#ribbon-rain)" />
                    <Path d={rainLine} fill="none" stroke={hue.glow} strokeOpacity={0.9} strokeWidth={1.5} />
                  </>
                )}
                {tempPoints.length > 1 && (
                  <Path
                    d={smoothPath(tempPoints)}
                    fill="none"
                    stroke={dark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.55)'}
                    strokeWidth={1.5}
                    strokeLinecap="round"
                  />
                )}
              </Svg>
            </>
          )}
        </View>
        <View className="mt-1.5 flex-row">
          {hours.map((h, i) => (
            <Pressable
              key={h.key}
              onPress={() => pick(i)}
              accessibilityRole="button"
              accessibilityLabel={hourSentence(h)}
              accessibilityState={{ selected: picked === i }}
              className="flex-1 items-center gap-1 py-0.5"
            >
              <View className="h-1.5 items-center justify-center">
                {h.hasItem ? (
                  <View className="h-1.5 w-1.5 rounded-full bg-foreground" />
                ) : h.isSunset ? (
                  <View className="h-0.5 w-2.5 rounded-full bg-warning" />
                ) : null}
              </View>
              <Text
                className={cn(
                  'font-mono text-[10px]',
                  h.isNow || picked === i
                    ? 'font-semibold text-primary'
                    : h.dayStart
                      ? 'font-semibold text-foreground'
                      : h.isSunset
                        ? 'text-warning'
                        : 'text-muted-foreground',
                )}
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {h.dayStart ?? h.label}
              </Text>
            </Pressable>
          ))}
        </View>
        {/* The chart itself answers a tap too: the hour under the finger. */}
        {width > 0 && (
          <Pressable
            accessible={false}
            className="absolute left-0 right-0"
            style={{ top: 14, height: CHART_H }}
            onPress={(e) => pick(Math.max(0, Math.min(hours.length - 1, Math.floor(e.nativeEvent.locationX / col))))}
          />
        )}
      </View>
    </View>
  );
}

function hourSentence(h: RibbonHour): string {
  const parts = [h.fullLabel];
  if (h.tempC !== null) parts.push(`${h.tempC} degrees`);
  parts.push(`${h.precipitationProbability}% chance of rain`);
  if (h.weatherCode !== null) parts.push(iconAndLabelForCode(h.weatherCode).label);
  return parts.join(', ');
}

function HourReadout({ hour, rainColor }: { hour: RibbonHour; rainColor: string }) {
  const condition = hour.weatherCode !== null ? iconAndLabelForCode(hour.weatherCode) : null;
  const mono = { fontVariant: ['tabular-nums' as const] };
  return (
    <>
      <Text className="font-mono text-[11px] font-semibold text-foreground" style={mono}>
        {hour.fullLabel}
      </Text>
      {condition && <condition.Icon size={14} className="text-foreground/70" />}
      {hour.tempC !== null && (
        <Text className="font-mono text-[11px] text-foreground" style={mono}>
          {hour.tempC}°
        </Text>
      )}
      <Text className="font-mono text-[11px] text-muted-foreground">·</Text>
      <Text className="font-mono text-[11px]" style={[mono, { color: rainColor }]}>
        {hour.precipitationProbability}% rain
      </Text>
      {condition && (
        <>
          <Text className="font-mono text-[11px] text-muted-foreground">·</Text>
          <Text numberOfLines={1} className="shrink text-[11px] text-muted-foreground">
            {condition.label}
          </Text>
        </>
      )}
    </>
  );
}

function RibbonKey({ rain, rainColor }: { rain: boolean; rainColor: string }) {
  return (
    <>
      <View className="h-0.5 w-3 rounded-full bg-foreground/55" />
      <Text className="text-[11px] text-muted-foreground">Temperature</Text>
      {rain && (
        <>
          <View className="ml-2 h-2 w-3 rounded-sm" style={{ backgroundColor: rainColor, opacity: 0.6 }} />
          <Text className="text-[11px] text-muted-foreground">Chance of rain</Text>
        </>
      )}
      <View className="flex-1" />
      <Text className="text-[11px] text-muted-foreground">Tap an hour for details</Text>
    </>
  );
}

/**
 * What the sky block's spot says when weather is on but there is none to
 * show: no home location to ask about, or the forecast didn't load. Without
 * it the block just vanished and the toggle looked broken.
 */
export function SkyNote({
  reason,
  onSetLocation,
  side = false,
}: {
  reason: 'noLocation' | 'unavailable';
  onSetLocation: () => void;
  /** Pop side stack (Guy's pick B): fills its column, icon then words, left aligned. */
  side?: boolean;
}) {
  const popCard = usePopSkyCard();
  const className = side
    ? 'flex-row items-center gap-2 rounded-[16px] bg-card/70 px-3 py-2.5'
    : 'max-w-[150px] shrink-0 items-end gap-1 rounded-[20px] bg-card/70 px-3.5 py-3';
  const textAlign = side ? 'min-w-0 flex-1 text-left' : 'text-right';
  if (reason === 'unavailable') {
    return (
      <View className={className} style={popCard} accessible accessibilityLabel="Weather couldn't load">
        <CloudOff size={20} className="text-muted-foreground" />
        <Text className={cn(textAlign, 'text-caption text-muted-foreground')}>Weather couldn't load</Text>
      </View>
    );
  }
  return (
    <Pressable
      onPress={onSetLocation}
      accessibilityRole="button"
      accessibilityLabel="Add your home address to see weather"
      className={cn(className, 'active:bg-card')}
      style={popCard}
    >
      <MapPin size={20} className="text-primary" />
      <Text className={cn(textAlign, 'text-caption font-medium text-primary')}>Add your home address for weather</Text>
    </Pressable>
  );
}

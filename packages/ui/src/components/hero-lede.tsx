// Hearth v2 (Pulse, H1): the Hero lede. A surface leads with one huge number
// (the `hero` step on Home, `hero-section` on a section screen) and says what
// it counts in words beside it: "3 of 7 left today", "12 to buy". At most one
// per surface, and it is the lede: rows and tiles below never restate it.
import * as React from 'react';
import { StyleSheet, Text, View, type ViewProps } from 'react-native';
import Animated, { Easing, cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { GRAPHITE_HEAD, graphiteHeaderLabelMute, HERO_ROLL_MS, MOTION_DURATIONS_MS, POP_ALL_CLEAR, POP_COUNT_ROLL, heroRollDirection, isMoneyText, meterSegments, springPhysics } from '@homeup/core';
import { cn } from '../lib/cn';
import { MeterTrack, useMeterFill } from './meter-track';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { SKETCH_MONEY_FACE, usePopPage } from '../theme/sketch';
import { PopMarker, popHeroGlow } from './pop-marker';
import { ArriveView } from './arrive';
import { HeadView, HeadWrap, LedeText } from './page-head-parts';
import { PopShrinkPart, usePopShrinkProgress } from './pop-shrink-header';
import { useLoop } from '../primitives/use-loop';

const SWIFT_OUT = Easing.bezier(0.16, 1, 0.3, 1);

export interface HeroLedeProps extends ViewProps {
  /** The number or short value the surface leads with (tabular). */
  value: React.ReactNode;
  /** What the value counts, in words, set beside it: "of 7 left today". */
  label?: React.ReactNode;
  /** One muted line of secondary fragments under the number. */
  caption?: React.ReactNode;
  /** 'home' is the full Hero step; 'section' the smaller one for section screens. */
  size?: 'home' | 'section';
  /** H3: the lede's own segmented meter (done of total). */
  meter?: { done: number; total: number };
  /** Status tone for the value; status hues stay text (H2). */
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
  /** 'inline' stacks the label and caption in a column beside the number, so
   *  a busy section screen's lede is one row (Groceries). */
  layout?: 'stacked' | 'inline';
  /** Inline layout only: the screen's actions, at the row's far end. */
  trailing?: React.ReactNode;
  /**
   * Under Pop: three marker ticks are drawn over the number, one after the
   * other, when everything on the surface is done (All clear). Other themes
   * ignore it.
   */
  ticked?: boolean;
  /** The number's size in px when a layout asks for its own (the Pop sky band header's count, core POP_SKY_BAND.numPx). */
  valuePx?: number;
}

const TONE_CLASS: Record<NonNullable<HeroLedeProps['tone']>, string> = {
  neutral: 'text-foreground',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
};

export function HeroLede({ value, label, caption, size = 'section', meter, tone = 'neutral', layout = 'stacked', trailing, ticked, valuePx, className, ...props }: HeroLedeProps) {
  // The section step's line height to size ratio (62 / 64), kept at a size of the layout's own.
  const valueStyle = valuePx ? { fontSize: valuePx, lineHeight: Math.round((valuePx * 62) / 64) } : undefined;
  const head = useThemeMaterial().kit.head;
  if (layout === 'inline') {
    return (
      <ArriveView className={cn('gap-2', className)} {...props}>
        <View className="flex-row items-center gap-2.5" pointerEvents="box-none">
          <TickedValue ticked={ticked}>
            <HeroValue part={ticked ? null : 'num'} value={value} className={cn(size === 'home' ? 'text-hero' : 'text-hero-section', TONE_CLASS[tone])} />
          </TickedValue>
          <View className="min-w-0 flex-1 gap-0.5" pointerEvents="none">
            {label != null && (
              <LedeText part="label" numberOfLines={2} className="self-start text-title text-muted-foreground">
                {label}
              </LedeText>
            )}
            {caption != null && (
              <LedeText part="fade" numberOfLines={2} className="text-caption text-muted-foreground">
                {caption}
              </LedeText>
            )}
          </View>
          {trailing}
        </View>
        {meter && (
          <HeadWrap part="fade">
            <SegmentMeter done={meter.done} total={meter.total} />
          </HeadWrap>
        )}
      </ArriveView>
    );
  }
  if (head === 'number' && size === 'home') return <NumberHead value={value} label={label} caption={caption} meter={meter} tone={tone} ticked={ticked} className={className} {...props} />;
  return (
    <ArriveView className={cn('gap-2', className)} {...props}>
      <View className="flex-row flex-wrap items-end gap-x-2.5">
        <TickedValue ticked={ticked}>
          <HeroValue part={ticked ? null : 'num'} value={value} className={cn(size === 'home' ? 'text-hero' : 'text-hero-section', TONE_CLASS[tone])} style={valueStyle} />
        </TickedValue>
        {label != null && (
          <LedeText part="label" className={cn('text-title text-muted-foreground', size === 'home' ? 'pb-3' : 'pb-2')}>
            {label}
          </LedeText>
        )}
      </View>
      {meter && (
        <HeadWrap part="fade">
          <SegmentMeter done={meter.done} total={meter.total} />
        </HeadWrap>
      )}
      {caption != null && (
        <LedeText part="fade" className="text-caption text-muted-foreground">
          {caption}
        </LedeText>
      )}
    </ArriveView>
  );
}

/**
 * Graphite's head (kit.head 'number', mock phone.css .hn): the number, with
 * its label and caption in a column beside it, standing on the number's
 * foot, and the segments under both (GRAPHITE_HEAD).
 */
function NumberHead({ value, label, caption, meter, tone = 'neutral', ticked, className, ...props }: Omit<HeroLedeProps, 'size' | 'layout' | 'trailing'>) {
  const H = GRAPHITE_HEAD;
  const fold = usePopShrinkProgress();
  const muteStyle = useAnimatedStyle(() => ({ opacity: fold ? graphiteHeaderLabelMute(fold.value) : 0 }));
  const openStyle = useAnimatedStyle(() => ({ opacity: fold ? 1 - graphiteHeaderLabelMute(fold.value) : 1 }));
  const labelFace = { fontSize: H.label.size, lineHeight: H.label.lineHeight, fontWeight: H.label.weight, letterSpacing: H.label.tracking * H.label.size } as const;
  return (
    <ArriveView className={className} pointerEvents="box-none" {...props}>
      <View className="flex-row items-end" style={{ gap: H.label.gap }} pointerEvents="box-none">
        {/* Inside Home's folding header (HOUP-760) each piece is a part of the fold; anywhere else the parts hold still. */}
        <PopShrinkPart part="num" fontPx={H.number.size} pointerEvents="none">
          <TickedValue ticked={ticked}>
            <HeroValue
              value={value}
              className={cn('text-hero', TONE_CLASS[tone ?? 'neutral'])}
              style={{ fontSize: H.number.size, lineHeight: H.number.lineHeight, fontWeight: H.number.weight, letterSpacing: H.number.tracking * H.number.size }}
            />
          </TickedValue>
        </PopShrinkPart>
        {(label != null || caption != null) && (
          <View className="min-w-0 flex-1" style={{ paddingBottom: H.label.lift }} pointerEvents="box-none">
            {label != null && (
              <PopShrinkPart part="label" fontPx={H.label.size} pointerEvents="none" className="self-start">
                <Animated.View style={fold ? openStyle : null}>
                  <Text className="font-heading text-foreground" style={labelFace}>
                    {label}
                  </Text>
                </Animated.View>
                {/* Folded, the label is the mock's plain muted one (HOUP-760): the two cross-fade. */}
                {fold ? (
                  <Animated.View style={[StyleSheet.absoluteFill, muteStyle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <Text className="text-muted-foreground" style={[labelFace, { fontWeight: '400' }]}>
                      {label}
                    </Text>
                  </Animated.View>
                ) : null}
              </PopShrinkPart>
            )}
            {caption != null && (
              <PopShrinkPart part="fade" pointerEvents="none">
                <Text className="text-muted-foreground" style={{ fontSize: H.label.caption, marginTop: 3, fontVariant: ['tabular-nums'] }}>
                  {caption}
                </Text>
              </PopShrinkPart>
            )}
          </View>
        )}
      </View>
      {meter && (
        <PopShrinkPart part="meter" pointerEvents="none" style={{ marginTop: H.segments.top }}>
          <SegmentMeter head done={meter.done} total={meter.total} />
        </PopShrinkPart>
      )}
    </ArriveView>
  );
}

/**
 * All clear under Pop: three marker ticks are drawn across the number, each
 * one after the last, the way a pen crosses a line off. Nothing is drawn in
 * another theme or under reduced motion, where they simply show.
 */
function TickedValue({ ticked, children }: { ticked?: boolean; children: React.ReactNode }) {
  const pop = useThemeMaterial().pop;
  const page = usePopPage();
  const [box, setBox] = React.useState<{ w: number; h: number } | null>(null);
  if (!ticked) return <>{children}</>;
  if (!pop) return <HeadWrap part="num">{children}</HeadWrap>;
  const { count, tiltDeg } = POP_ALL_CLEAR.ticks;
  return (
    <HeadView part="num" onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {children}
      {box != null &&
        Array.from({ length: count }, (_, i) => (
          <MarkerTick
            key={i}
            at={i}
            // Three strokes fan up and right out of the number's lower left,
            // each about as long as the number is tall.
            width={box.h * 0.7}
            left={box.w / 2 - box.h * 0.26}
            top={box.h * 0.66}
            tilt={tiltDeg[i] ?? 0}
            colour={page.look.alert}
          />
        ))}
    </HeadView>
  );
}

function MarkerTick({ at, width, top, left, tilt, colour }: { at: number; width: number; top: number; left: number; tilt: number; colour: string }) {
  const still = useStillMotion();
  const draw = useSharedValue(still ? 1 : 0);
  const { drawMs, gapMs, afterMs } = POP_ALL_CLEAR.ticks;
  React.useEffect(() => {
    if (still) return;
    draw.value = 0;
    draw.value = withDelay(afterMs + at * gapMs, withTiming(1, { duration: drawMs, easing: SWIFT_OUT }));
  }, [draw, still, at, drawMs, gapMs, afterMs]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${tilt}deg` }, { scaleX: draw.value }] }), [tilt]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left, top, width, height: 4.5, borderRadius: 3, backgroundColor: colour, transformOrigin: 'left center' }, style]}
    />
  );
}

const ROLL_SPRING = springPhysics(POP_COUNT_ROLL);

/**
 * The Hero number. When it changes from one number to another it rolls like
 * an odometer (Hearth §8 "Hero roll", core heroRollDirection): counting down,
 * the new number drops in from above and the old one falls away; counting
 * up, the reverse. Words, the first render and still motion just show.
 * Pop rolls it on a spring, so the new number lands with a little weight
 * (Hearth 8.2).
 */
function HeroValue({ value, className, style, part = null }: { value: React.ReactNode; className: string; style?: object; part?: 'num' | null }) {
  const still = useStillMotion();
  const material = useThemeMaterial();
  const pop = material.pop;
  const [height, setHeight] = React.useState(0);
  // The roll is decided while drawing, not in an effect: an effect set the spring going on the
  // UI thread before the new number was on the screen, so the old number moved first and the
  // count read 3, 2, 3, then rolled to 2 (phone frames). Each roll is a new pair of texts that
  // mounts with its first frame right (old in place, new out of sight) and starts once laid out.
  const [roll, setRoll] = React.useState<{ n: number; from: React.ReactNode; to: React.ReactNode; dir: -1 | 1 } | null>(null);
  const [shown, setShown] = React.useState(value);
  if (value !== shown) {
    const d = heroRollDirection(shown, value);
    setShown(value);
    setRoll(d === 0 || still || height === 0 ? null : { n: (roll?.n ?? 0) + 1, from: shown, to: value, dir: d });
  }
  const end = React.useCallback((n: number) => setRoll((was) => (was && was.n === n ? null : was)), []);
  // Marker sketch: a highlighter stroke behind the number's lower half;
  // money keeps the straight heading face and no stroke (Hearth 10.4).
  const page = usePopPage();
  const money = material.sketch && !material.pop && isMoneyText(shown);
  // Vapor (night): ink on the bright marker bands.
  const base = money
    ? [{ fontVariant: ['tabular-nums' as const] }, SKETCH_MONEY_FACE]
    : material.pop && page.look.dark
      ? // Audit pick "hero" B (Dec 5): no marker block at night; the number
        // itself glows yellow with a hard pink drop.
        { fontVariant: ['tabular-nums' as const], ...popHeroGlow(page.look) }
      : { fontVariant: ['tabular-nums' as const] };
  const text = style ? [base, style] : base;
  return (
    <HeadView part={part} pointerEvents="none" style={roll ? { overflow: 'hidden' } : undefined} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {/* Pop: three marker strokes in the page's accent, bigger than the number. */}
      {material.pop && !page.look.dark && <PopMarker color={page.tints.markHero} seed={5} lines={3} tight={false} inset={{ top: '6%', bottom: 0, left: -10, right: -10 }} tilt={-1.5} />}
      {material.sketch && !material.pop && !money && (
        <View pointerEvents="none" style={{ position: 'absolute', left: -2, right: -2, top: '58%', bottom: '10%', backgroundColor: material.sketchHighlight }} />
      )}
      {roll ? (
        <HeroRoll key={roll.n} roll={roll} height={height} pop={pop} className={className} text={text} onEnd={end} />
      ) : (
        <Text accessibilityRole="header" className={className} style={text}>
          {shown}
        </Text>
      )}
    </HeadView>
  );
}

/** One roll: the old number goes, the new one comes, on one clock that starts once both are laid out. */
function HeroRoll({
  roll,
  height,
  pop,
  className,
  text,
  onEnd,
}: {
  roll: { n: number; from: React.ReactNode; to: React.ReactNode; dir: -1 | 1 };
  height: number;
  pop: boolean;
  className: string;
  text: object | object[];
  onEnd: (n: number) => void;
}) {
  const t = useSharedValue(0);
  const { dir, n } = roll;
  const started = React.useRef(false);
  const go = React.useCallback(() => {
    if (started.current) return;
    started.current = true;
    const done = (finished?: boolean) => {
      'worklet';
      if (finished) runOnJS(onEnd)(n);
    };
    t.value = pop ? withSpring(1, ROLL_SPRING, done) : withTiming(1, { duration: HERO_ROLL_MS, easing: SWIFT_OUT }, done);
  }, [n, onEnd, pop, t]);
  const inStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - t.value) * dir * height }] }), [dir, height]);
  const outStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -t.value * dir * height }] }), [dir, height]);
  return (
    <>
      <Animated.Text accessibilityRole="header" className={className} style={[text, inStyle]} onLayout={go}>
        {roll.to}
      </Animated.Text>
      <Animated.Text
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className={className}
        style={[text, { position: 'absolute', left: 0, top: 0 }, outStyle]}
      >
        {roll.from}
      </Animated.Text>
    </>
  );
}

export interface SegmentMeterProps extends ViewProps {
  done: number;
  total: number;
  /** Most segments drawn; bigger totals scale down to fit one row. */
  max?: number;
  /** 'success' is the checklist meter (Hearth colour roles), as on the Now card. */
  tone?: 'primary' | 'success';
  /** The head of Home's own meter: under a theme with the number head (Graphite) it is drawn raised. */
  head?: boolean;
}

/**
 * H3 meter for a lede: one 3px segment per item, finished ones in coral. The
 * empty ones stay visible as a faint track with clear gaps between them, so
 * the meter reads as segments from the first item, not as one line.
 */

export function SegmentMeter({ done, total, max = 10, tone = 'primary', head: inHead, className, ...props }: SegmentMeterProps) {
  const raised = useThemeMaterial().kit.head === 'number' && !!inHead;
  const { count, filled } = meterSegments(done, total, raised ? GRAPHITE_HEAD.segments.max : max);
  const popFill = useMeterFill(tone === 'success');
  if (count === 0) return null;
  // Graphite (mock .segs): raised, sunk-in segments with clear gaps; the next one to fill pulses.
  if (raised) {
    const G = GRAPHITE_HEAD.segments;
    return (
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={`${done} of ${total} done`}
        accessibilityValue={{ min: 0, max: total, now: done }}
        className={cn('flex-row', className)}
        style={[{ gap: G.gap }, props.style]}
      >
        {Array.from({ length: count }, (_, i) => (
          <MeterSegment key={i} filled={i < filled} tone={tone} next={i === filled} raised />
        ))}
      </View>
    );
  }
  // Pop (audit pick hometop A): one thin outlined track split by ink lines,
  // not a row of separate hatched pills that read as buttons.
  if (popFill) {
    return (
      <MeterTrack
        accessibilityRole="progressbar"
        accessibilityLabel={`${done} of ${total} done`}
        accessibilityValue={{ min: 0, max: total, now: done }}
        className={cn('h-[3px] flex-row', className)}
        {...props}
      >
        {Array.from({ length: count }, (_, i) => (
          <View
            key={i}
            style={[
              { flex: 1, height: '100%' },
              i < filled ? [popFill, { borderRightWidth: 0 }] : null,
              i < count - 1 ? { borderRightWidth: 2, borderColor: popFill.borderColor } : null,
            ]}
          />
        ))}
      </MeterTrack>
    );
  }
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={`${done} of ${total} done`}
      accessibilityValue={{ min: 0, max: total, now: done }}
      className={cn('flex-row gap-1.5', className)}
      {...props}
    >
      {Array.from({ length: count }, (_, i) => (
        <MeterSegment key={i} filled={i < filled} tone={tone} />
      ))}
    </View>
  );
}

/**
 * One segment. Filling sweeps the coral in from its left edge at slow
 * (MO: transform only); emptying (an undo) retreats at fast. It mounts at
 * its value, so only a change animates, and Reanimated's default
 * ReduceMotion.System makes both instant under reduced motion.
 */

const RAISED_TRACK = {
  height: GRAPHITE_HEAD.segments.height,
  borderRadius: GRAPHITE_HEAD.segments.radius,
  backgroundColor: GRAPHITE_HEAD.segments.track,
  boxShadow: GRAPHITE_HEAD.segments.inset,
} as const;

function MeterSegment({ filled, tone, next, raised }: { filled: boolean; tone: 'primary' | 'success'; next?: boolean; raised?: boolean }) {
  const fill = useSharedValue(filled ? 1 : 0);
  React.useEffect(() => {
    fill.value = withTiming(filled ? 1 : 0, {
      duration: filled ? MOTION_DURATIONS_MS.slow : MOTION_DURATIONS_MS.fast,
      easing: SWIFT_OUT,
    });
  }, [filled, fill]);
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }));
  // Pop: a lit segment is a solid colour, never a theme var (on a Vapor block
  // the success var turns ink, so a filled segment vanished into the hatching).
  const popDone = useMeterFill(tone === 'success');
  if (raised) {
    return (
      <View className="flex-1 overflow-hidden" style={RAISED_TRACK}>
        <Animated.View style={[{ transformOrigin: 'left' }, fillStyle]} className={cn('absolute inset-0', tone === 'success' ? 'bg-success' : 'bg-primary')} />
        {next && <NextPulse tone={tone} />}
      </View>
    );
  }
  return (
    <MeterTrack className="h-[3px] flex-1 overflow-hidden rounded-full bg-foreground/15">
      <Animated.View style={[{ transformOrigin: 'left' }, popDone, fillStyle]} className={cn('absolute inset-0 rounded-full', tone === 'success' ? 'bg-success' : 'bg-primary')} />
    </MeterTrack>
  );
}

/** The next segment to fill breathes in the accent (mock .segs i.nx, mb-nx), unless motion is still. */
function NextPulse({ tone }: { tone: 'primary' | 'success' }) {
  const still = useStillMotion();
  const o = useSharedValue(0);
  const { low, high } = GRAPHITE_HEAD.segments.pulse;
  useLoop(o, {
    enabled: !still,
    from: low,
    cycle: () => {
      const half = GRAPHITE_HEAD.segments.pulseMs / 2;
      return withSequence(withTiming(high, { duration: half, easing: Easing.inOut(Easing.ease) }), withTiming(low, { duration: half, easing: Easing.inOut(Easing.ease) }));
    },
    rest: () => {
      cancelAnimation(o);
      o.value = 0;
    },
  });
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View pointerEvents="none" style={style} className={cn('absolute inset-0', tone === 'success' ? 'bg-success' : 'bg-primary')} />;
}

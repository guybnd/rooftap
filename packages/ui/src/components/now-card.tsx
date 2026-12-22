// Hearth v2 (Pulse): the Now card. Home's one "do this next" item, sitting
// under the Hero lede: its section tile, a Display title, one meta line and,
// for anything that can be finished, the slide-to-finish track. Tapping the
// card opens the item (M3's tap path); the slide is the only way to finish
// from here, so a stray tap never completes anything.
//
// Key it by the item id so a finished item's track resets for the next one.
//
// NowCardPager is how Home shows it: the next few things in order (core
// pickNowQueue), one card at a time. Swipe sideways on the card's top (tile,
// title and meta) to look ahead or back; the slide track below keeps its own
// sideways drag and never turns the page, and a vertical drag stays the
// screen's scroll. The chevrons beside the page dots are the visible path
// (M3). Finishing a card celebrates on it (SlideToComplete's burst), then the
// card leaves and the next one arrives in its place; the item is only marked
// done once it has left, so the finish lands with the card's exit.
//
// Under Pop the pager is a stack of stickers instead (now-card-stack.tsx):
// flick the top card to the back, and a finished card is stamped Done and
// peels off. NowCardPager picks the one for the theme.
//
// A card with a `body` (a dated checklist's items) opens in place instead:
// tapping its top shows the body inside the card, tapping again folds it,
// and turning the page folds it too. `progress` gives such a card its own
// segmented meter under the meta line (H3: the meter sits with its list).
import { notePopGrowSource } from '../primitives/pop-grow-source';
import * as React from 'react';
import { Pressable, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector, type GestureType } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming, type AnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { ChevronDown, ChevronLeft, ChevronRight } from '../icons';
import { MOTION_DURATIONS_MS, VAPOR, createNowCardLink, nowQueueIndex, type NowCardLink } from '@homeup/core';
import { cn } from '../lib/cn';
import { kitFaceStyle } from '../lib/kit-face';
import { useLatestCallback } from '../lib/use-latest-callback';
import { ArriveView } from './arrive';
import { EdgeLight } from './edge-light';
import { Text } from './text';
import { usePopBlockIconInk } from '../theme/pop-ink';
import { PopSinkBox, popPressEnd, popPressRest, usePopPress, type PopPress } from '../primitives/pop-press';
import { useThemeMaterial, useStillMotion } from '../theme/theme-provider';
import { usePopInk, usePopPage, useSketchBox, useSketchHeading } from '../theme/sketch';
import { SegmentMeter } from './hero-lede';
import { LeadingTile, type LeadingTileIcon } from './leading-tile';
import { SlideToComplete } from './slide-to-complete';

const PRESSED = { opacity: 0.8 } as const;

export interface NowCardProps {
  /** Section whose tile the item wears (core heroItemSectionId). */
  sectionId: string;
  Icon: LeadingTileIcon;
  /** Micro-label over the title: "Now", "Next up", "Overdue". */
  eyebrow: string;
  /** Tints the eyebrow: status hues stay text (H2). */
  eyebrowTone?: 'muted' | 'warning' | 'danger';
  title: string;
  /** One line of meta fragments: time, countdown, where it's from. */
  meta?: React.ReactNode;
  /** The item's own progress (a checklist's items), drawn as a segmented meter under the meta. */
  progress?: { done: number; total: number } | null;
  /**
   * What the card shows when it's open (a checklist's items). With a body,
   * tapping the card's top opens and folds it instead of calling `onOpen`.
   */
  body?: React.ReactNode;
  onOpen?: () => void;
  /** Omit for an item that can't be finished (a viewing, a calendar event). */
  onComplete?: () => void;
  /**
   * What sits at the card's foot when it can't be finished (an event's place,
   * end time and actions), where a to-do has its slide track.
   */
  footer?: React.ReactNode;
  className?: string;
}

/** How the Pop stack (now-card-stack.tsx) draws a card: in a box of its own, with no drop of the card's. */
export interface NowCardDeckSlot {
  /** The card's press, so the stack can knock it (a stamp lands, a card comes back on top). */
  press: PopPress;
  /** How far the face sinks: the stack's step, since the cards under it stand where its drop would. */
  travel: { dx: number; dy: number };
  /** The height of the card's content (inside its padding) as it changes, and how far into the card it starts (border and padding). */
  onContentHeight?: (height: number, top: number) => void;
  /** For the content: a card that shows only its edge hides it. */
  contentStyle?: StyleProp<AnimatedStyle<ViewStyle>>;
  /** The card fills the box the stack gives it (a card under the top one). */
  fill?: boolean;
  /** False for a card that takes no touches: one under the top, or one that is leaving. */
  live?: boolean;
}

export interface NowCardInternalProps extends NowCardProps {
  /** Pop: the pager strip along the card's top edge (Guy picked B, Dec 5). */
  strip?: { index: number; count: number; onPick: (at: number) => void };
  /** The pager's page-turn pan, claimed on the card's top only (never the slide track). */
  headGesture?: GestureType;
  /** Whether the body shows; only a card with a body opens. */
  expanded?: boolean;
  onToggleExpanded?: () => void;
  /** Pop: the card is one of a stack. */
  deck?: NowCardDeckSlot;
  /** Pop: the card's fill, whatever its item's section (Home's card under the today bar, HOUP-884). */
  fill?: string | null;
  /**
   * Graphite's deck (now-card-deck.tsx): the card fills the box the deck gives it, so every card is
   * the deck's one height with one face, and reports its content's height (padding included; add NOW_CARD_CHROME for the border).
   */
  box?: { onContentHeight: (height: number) => void };
}

const EYEBROW_TONE: Record<NonNullable<NowCardProps['eyebrowTone']>, string> = {
  muted: 'text-muted-foreground',
  warning: 'text-warning',
  danger: 'text-destructive',
};

/** The fold chevron: muted, or soft ink on a Vapor block (an icon is not Text, so it reads the block itself). */
function FoldChevron() {
  const ink = usePopBlockIconInk();
  return ink ? <ChevronDown size={20} color={ink} /> : <ChevronDown size={20} className="text-muted-foreground" />;
}

export function NowCard(props: NowCardProps) {
  const [expanded, setExpanded] = React.useState(false);
  // A block of its page (HOUP-783), so a card on its own (Insurance's renewal card) moves with the page's arrive.
  // Inside another block (a stack, a Home part) it moves with that one.
  return (
    <ArriveView>
      <NowCardFrame {...props} expanded={expanded} onToggleExpanded={() => setExpanded((open) => !open)} />
    </ArriveView>
  );
}

export function NowCardFrame({
  sectionId,
  Icon,
  eyebrow,
  eyebrowTone = 'muted',
  title,
  meta,
  progress,
  body,
  onOpen,
  onComplete,
  footer,
  className,
  headGesture,
  expanded = false,
  onToggleExpanded,
  strip,
  deck,
  box,
  fill,
}: NowCardInternalProps) {
  const material = useThemeMaterial();
  // The Now card is Home's main card: at night it keeps its full colour.
  const sketch = useSketchBox({ main: true, fill });
  const headingFace = useSketchHeading();
  const opensInPlace = body != null && !!onToggleExpanded;
  const onPress = opensInPlace ? onToggleExpanded : onOpen;
  // The whole top of the card is one tap target (title, meta and the
  // checklist meter) that opens or unfolds the item. It is a gesture-handler
  // Tap raced against the page swipe: an RN Pressable inside the swipe's
  // detector lost its touches on Android, so the card could not be opened.
  const [pressing, setPressing] = React.useState(false);
  // Pop (Hearth 8.2): the whole card sinks onto its drop instead of dimming.
  // It sinks once the finger has rested on its top; a page swipe or a scroll
  // that starts there never presses it, and a quick tap dips as it opens.
  const sinks = material.pop;
  const ownPress = usePopPress();
  const press = deck?.press ?? ownPress;
  const { sink, pulled } = press;
  // Pop, round 2 "open": a sheet the card opens grows out of the card (BottomSheet's grow mode).
  const pressOpen = React.useMemo(
    () =>
      onPress && !opensInPlace
        ? () => {
            notePopGrowSource(press.grow?.() ?? null);
            onPress();
          }
        : onPress,
    [onPress, opensInPlace, press]
  );
  const tap = React.useMemo(
    () =>
      Gesture.Tap()
        .enabled(!!onPress)
        .maxDistance(10)
        .onBegin(() => {
          'worklet';
          if (sinks) popPressRest(sink, pulled);
          else runOnJS(setPressing)(true);
        })
        .onFinalize((_e, success) => {
          'worklet';
          if (sinks) popPressEnd(sink, pulled, success);
          else runOnJS(setPressing)(false);
          if (success && pressOpen) runOnJS(pressOpen)();
        }),
    [onPress, pressOpen, sinks, sink, pulled]
  );
  const topGesture = React.useMemo(() => (headGesture ? Gesture.Race(headGesture, tap) : tap), [headGesture, tap]);
  const head = (
    <View
      className="gap-2"
      style={pressing && !sinks ? PRESSED : undefined}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`${eyebrow}: ${title}`}
      accessibilityHint={opensInPlace ? (expanded ? 'Folds the list' : 'Shows the list') : onOpen ? 'Opens the item' : undefined}
      accessibilityState={opensInPlace ? { expanded, disabled: !onPress } : { disabled: !onPress }}
      onAccessibilityTap={onPress}
    >
      <View className="flex-row items-center gap-3">
        <LeadingTile sectionId={sectionId} Icon={Icon} size="lg" keyword={title} glow="art" />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className={cn('text-micro-label uppercase', EYEBROW_TONE[eyebrowTone])}>{eyebrow}</Text>
          <Text numberOfLines={2} className="text-display text-foreground" style={headingFace}>
            {title}
          </Text>
          {/* Audit pick nowgap A: row one is icon, title and time; row two the slider. */}
          {meta != null && (
            <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
              {typeof meta === 'string' || typeof meta === 'number' ? <Text className="text-data-fragment text-muted-foreground">{meta}</Text> : meta}
            </View>
          )}
        </View>
        {opensInPlace && (
          <View style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
            <FoldChevron />
          </View>
        )}
      </View>
      {progress && progress.total > 0 && (
        <View className="flex-row items-center gap-2.5 pl-[54px]">
          <SegmentMeter done={progress.done} total={progress.total} tone="success" className="flex-1" />
          <Text className="text-data-fragment text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {progress.done} of {progress.total}
          </Text>
        </View>
      )}
    </View>
  );
  const cardStyle = [{ boxShadow: material.cardShadow }, kitFaceStyle(material.kit.face), sketch.style, strip ? STRIP_CLIP : null];
  // Round 2 "open": the sheet's fading copy of the card is its head alone, drawn plain. The whole inside
  // holds the card's gestures and reports its height to the stack, which a second mount in the sheet broke.
  const growCopy = (
    <View className="gap-3" pointerEvents="none">
      {head}
    </View>
  );
  // Graphite: the item's hue lights the card's corner and breathes (core GRAPHITE_GLOW). It fills
  // the card's face, so a box card draws it in the face, outside its measured content.
  const light = <EdgeLight sectionId={sectionId} className="rounded-3xl" breathe />;
  const content = (
      <>
        {strip && <PagerStrip {...strip} />}
        {/* The whole card above the slider turns the page (Guy: only the
            title took a swipe); the slider keeps its own drag. */}
        <GestureDetector gesture={topGesture}>
          <View collapsable={false}>{head}</View>
        </GestureDetector>
        {opensInPlace && expanded && <View>{body}</View>}
        {/* Each card is as tall as its own content (the pager eases between
            heights), so nothing pushes the slider down. */}
        {onComplete && (
          <SlideToComplete
            onComplete={onComplete}
            label={progress && progress.total > 0 && progress.done < progress.total ? `Slide to finish, ${progress.total - progress.done} not ticked` : undefined}
          />
        )}
        {!onComplete && footer != null && <View>{footer}</View>}
      </>
  );
  const inside = (
    <sketch.Group>
      {light}
      {content}
    </sketch.Group>
  );
  // Pop: the card is a sticker that sinks, so its drop is a layer under it
  // and a wrapper keeps its place (a `className` from outside places the card).
  if (sinks && deck) {
    // One of a stack: the stack draws the drop and sets the box. The content
    // keeps its own height inside the face, so the stack can read it.
    const onContent = deck.onContentHeight;
    return (
      <PopSinkBox
        wrapperClassName={className}
        wrapperStyle={deck.fill ? DECK_FILL : undefined}
        className={DECK_CARD}
        style={[cardStyle, deck.fill ? DECK_FACE_FILL : DECK_FACE]}
        travel={deck.travel}
        press={press}
        growClone={growCopy}
        pointerEvents={deck.live === false ? 'none' : 'auto'}
      >
        <Animated.View
          className="gap-3"
          // Its own height whatever the box the stack gives it: the stack reads this to size the box.
          style={[CONTENT_KEEPS_HEIGHT, deck.contentStyle]}
          onLayout={onContent ? (e) => onContent(Math.round(e.nativeEvent.layout.height), e.nativeEvent.layout.y) : undefined}
        >
          {inside}
        </Animated.View>
      </PopSinkBox>
    );
  }
  if (sinks) {
    return (
      <PopSinkBox wrapperClassName={className} className={CARD} style={cardStyle} press={press} growClone={growCopy} eagerUnder>
        {inside}
      </PopSinkBox>
    );
  }
  if (box) {
    return (
      <View className={cn(BOX_CARD, className)} style={[cardStyle, BOX_FACE_FILL]}>
        <sketch.Group>
          {light}
          {/* The padding sits on the measured View, so the height read is the card's less its border. */}
          <View className="gap-3 p-4" onLayout={(e) => box.onContentHeight(Math.round(e.nativeEvent.layout.height))}>
            {content}
          </View>
        </sketch.Group>
      </View>
    );
  }
  return (
    <View className={cn(CARD, className)} style={cardStyle}>
      {inside}
    </View>
  );
}

/** A box card's border around its measured content (the padding is measured with it): its height is the content's plus this. */
export const NOW_CARD_CHROME = 2 * 1;
/** A box card's face: the padding moves onto its measured content. */
const BOX_CARD = 'rounded-3xl border border-border/60 bg-card';
/** A box card is pinned to its box's four sides, so its one face is the box's height. */
const BOX_FACE_FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, overflow: 'hidden' } as const;

const CARD = 'gap-3 rounded-3xl border border-border/60 bg-card p-4';
const STRIP_CLIP = { overflow: 'hidden' } as const;
/** A stack card: the same card, with its gap on the content box inside it. */
const CONTENT_KEEPS_HEIGHT = { flexShrink: 0 } as const;
const DECK_CARD = 'rounded-3xl border border-border/60 bg-card p-4';
const DECK_FACE = { boxShadow: 'none' } as const;
// The card under the top one fills the stack's box and is cut to it. Pinned
// to the box's four sides, not grown into it: on a phone a face that was
// taller (the card was on top a moment ago) did not shrink back, and showed
// below the stack (phone test, Dec 8 2026).
const DECK_FACE_FILL = { boxShadow: 'none', position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, overflow: 'hidden' } as const;
const DECK_FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;

/**
 * Pop pager (Guy picked B, Dec 5; BUILD-SPEC "Home Now card pager"): a 9 px
 * strip inside the card's top edge, one segment per item split by ink
 * lines, the current one in the accent. Each card draws its own place, so
 * the strip turns with the swipe. Tapping a segment jumps to it.
 */
function PagerStrip({ index, count, onPick }: { index: number; count: number; onPick: (at: number) => void }) {
  const page = usePopPage();
  const ink = usePopInk();
  const track = page.night ? VAPOR.lemon : '#FFFFFF';
  const on = page.night ? VAPOR.pink : page.accent;
  const shown = Math.min(count, 8);
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Up next"
      accessibilityValue={{ text: `item ${index + 1} of ${count}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment' && index < count - 1) onPick(index + 1);
        if (e.nativeEvent.actionName === 'decrement' && index > 0) onPick(index - 1);
      }}
      style={{ flexDirection: 'row', height: 11.5, marginTop: -16, marginHorizontal: -16, marginBottom: -8, borderBottomWidth: 2.5, borderColor: ink }}
    >
      {Array.from({ length: shown }, (_, at) => {
        // Past eight items the last segment stands for the rest.
        const current = at === Math.min(index, shown - 1);
        return (
          <Pressable
            key={at}
            importantForAccessibility="no"
            hitSlop={{ top: 4, bottom: 12 }}
            onPress={() => !current && onPick(at)}
            style={{ flex: 1, backgroundColor: current ? on : track, borderLeftWidth: at ? 2 : 0, borderColor: ink }}
          />
        );
      })}
    </View>
  );
}

export interface NowCardPagerItem extends Omit<NowCardProps, 'className'> {
  /** The item's id: pages are keyed by it and the pager stays on it as the queue changes. */
  id: string;
}

/** Steers the Pop stack from outside (Home's today bar and the row under the card, HOUP-884). */
export interface NowCardPagerHandle {
  /**
   * Brings this item's card on top, along the today bar. Each move returns the id of the
   * card it heads for, or null when the stack refuses it (a card is in flight), so the bar's
   * mark can set off with the move and not wait for the card to land (HOUP-916).
   */
  goTo: (id: string) => string | null;
  next: () => string | null;
  back: () => string | null;
}

/** Home's link from the card stack to its today bar (HOUP-932): pass it to both. */
export function useNowCardLink(): NowCardLink<SharedValue<number>> {
  const [link] = React.useState(() => createNowCardLink<SharedValue<number>>());
  return link;
}

export interface NowCardPagerProps {
  /** The queue, in order (core pickNowQueue). Empty renders nothing. */
  items: NowCardPagerItem[];
  /** Pop: every card in this colour (the today bar's current segment), and no strip in the card's top edge. */
  fill?: string | null;
  /** Pop: tells which item is on top, its place and the queue's length, whenever that changes. */
  onTop?: (id: string | null, index: number, count: number) => void;
  /** Pop: steer the stack from outside. */
  handle?: React.Ref<NowCardPagerHandle>;
  /** Pop: the stack tells Home's today bar where it is, frame by frame (HOUP-932, useNowCardLink). */
  link?: NowCardLink<SharedValue<number>> | null;
  className?: string;
  style?: StyleProp<ViewStyle>;
  /**
   * The gap the screen's column leaves under the card. Under Pop the last
   * card is still drawn while it leaves, and this gap closes with its place.
   */
  gap?: number;
}
/** Space between pages; matches the screen gutter so a neighbour waits just off the edge. */
// Wide enough that a neighbour and its hard shadow sit past the screen edge,
// not peeking into the screen padding.
const PAGE_GAP = 28;
/** A release past this share of a page (or a flick) turns it. */
const TURN_AT = 0.22;
const FLICK_VELOCITY = 600;
/** Drag resistance past the first and last page. */
const EDGE_RESIST = 0.25;
/** The finished card's beat: the thumb lands (fast), the burst plays (slow), a breath (fast). */
const CELEBRATE_MS = MOTION_DURATIONS_MS.fast + MOTION_DURATIONS_MS.slow + MOTION_DURATIONS_MS.fast;
/** How far the finished card drifts as it leaves, and the next one as it arrives. */
const SHIFT_PX = 16;
/** If the finished item hasn't left the queue by then, bring the card back anyway. */
const ARRIVE_FALLBACK_MS = 400;
const SWIFT_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_IN = Easing.bezier(0.42, 0, 1, 1);

/** How the card got to its page: a swipe (its release already animates), a chevron (glide there), or neither (jump). */
type Via = 'gesture' | 'button' | null;

/**
 * The strip of pages: Home's big card everywhere but Pop, where the stack in
 * now-card-stack.tsx takes over. NowCardPager picks between the two, and it
 * lives beside the stack so that this file imports nothing from there.
 */
export function NowCardStrip({ items, className, style }: NowCardPagerProps) {
  const reduceMotion = useStillMotion();
  const popPager = useThemeMaterial().pop;
  const [width, setWidth] = React.useState(0);
  // Which item the person paged to (null follows the head), where it was, so
  // the card holds its place when that item leaves the queue, and how they got there.
  const [anchor, setAnchor] = React.useState<{ id: string | null; index: number; via: Via }>({ id: null, index: 0, via: null });
  // The item whose slide just finished, while it celebrates and leaves.
  const [celebratingId, setCelebratingId] = React.useState<string | null>(null);
  // The card opened in place (its body showing). Turning the page folds it.
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const ids = items.map((item) => item.id);
  const idsKey = ids.join('|');
  const count = items.length;
  const index = nowQueueIndex(ids, celebratingId ?? anchor.id, anchor.index);
  const stride = width + PAGE_GAP;

  const offset = useSharedValue(0);
  // Each card keeps its own content height (Guy: a short card in a pager of
  // tall ones read as a big empty box), and the pager eases to the height of
  // the card in view. -1 = not measured yet, so the first frame is natural.
  const [heights, setHeights] = React.useState<Record<string, number>>({});
  const pagerHeight = useSharedValue(-1);
  // The measured heights in page order, for the swipe worklet: the pager's
  // height follows the finger from this card's height to the next one's.
  const pageHeights = useSharedValue<number[]>([]);
  const fade = useSharedValue(1);
  const shift = useSharedValue(0);
  // One stable box for the timers and the finish still owed, so unmount can flush it.
  const run = React.useRef<{ timers: ReturnType<typeof setTimeout>[]; owed: NowCardPagerItem | null; leftId: string | null }>({
    timers: [],
    owed: null,
    leftId: null,
  });
  // The anchor and page width the strip was last parked for, so a turn is
  // honoured once and a resize always jumps.
  const parked = React.useRef({ anchor, stride });

  // Park the strip on the current page: glide there after a chevron, leave a
  // swipe to the animation its release already started, and jump for
  // anything else (first layout, a resize, the queue changing under the card).
  React.useLayoutEffect(() => {
    const fresh = parked.current.anchor !== anchor && parked.current.stride === stride && anchor.index === index;
    parked.current = { anchor, stride };
    const via = fresh ? anchor.via : null;
    const target = -index * stride;
    if (via === 'button') offset.value = withTiming(target, { duration: MOTION_DURATIONS_MS.base, easing: SWIFT_OUT });
    else if (via !== 'gesture') offset.value = target;
    // Runs on a page or width change only; the anchor is read as it stands then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, stride, offset]);

  const goTo = (target: number, source: Exclude<Via, null>) => {
    if (target < 0 || target >= ids.length || target === index) return;
    setExpandedId(null);
    setAnchor({ id: target === 0 ? null : ids[target], index: target, via: source });
  };
  const goToFromGesture = (target: number) => goTo(target, 'gesture');

  // The next card arrives where the finished one left: drift in and fade up.
  const arrive = React.useCallback(() => {
    if (run.current.leftId === null) return;
    run.current.leftId = null;
    if (reduceMotion) {
      fade.value = 1;
      shift.value = 0;
      return;
    }
    shift.value = SHIFT_PX;
    fade.value = withTiming(1, { duration: MOTION_DURATIONS_MS.slow, easing: SWIFT_OUT });
    shift.value = withTiming(0, { duration: MOTION_DURATIONS_MS.slow, easing: SWIFT_OUT });
  }, [reduceMotion, fade, shift]);

  const settle = React.useCallback(() => {
    const item = run.current.owed;
    run.current.owed = null;
    if (!item) return;
    run.current.leftId = item.id;
    setCelebratingId(null);
    item.onComplete?.();
    run.current.timers.push(setTimeout(arrive, ARRIVE_FALLBACK_MS));
  }, [arrive]);

  // Once the finished item is out of the queue, the strip has re-laid itself
  // out behind the faded card and the next one can arrive.
  React.useEffect(() => {
    const leftId = run.current.leftId;
    if (leftId !== null && !ids.includes(leftId)) arrive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, arrive]);

  const celebrate = (item: NowCardPagerItem, at: number) => {
    run.current.owed = item;
    setCelebratingId(item.id);
    setAnchor({ id: at === 0 ? null : item.id, index: at, via: null });
    const leaveMs = reduceMotion ? 0 : MOTION_DURATIONS_MS.exit;
    run.current.timers.push(
      setTimeout(() => {
        if (reduceMotion) return;
        fade.value = withTiming(0, { duration: leaveMs, easing: EASE_IN });
        shift.value = withTiming(-SHIFT_PX, { duration: leaveMs, easing: EASE_IN });
      }, CELEBRATE_MS),
      setTimeout(settle, CELEBRATE_MS + leaveMs)
    );
  };

  // Leaving mid-celebration still finishes the item.
  React.useEffect(() => {
    const box = run.current;
    return () => {
      box.timers.forEach(clearTimeout);
      const owed = box.owed;
      box.owed = null;
      owed?.onComplete?.();
    };
  }, []);

  // One pan per page (a gesture belongs to one detector), live only on the
  // page in view. It claims a clearly sideways drag; a vertical one fails it
  // and stays the screen's scroll. Built once per page set, not per render;
  // goTo is a fresh closure, so the pans call the latest one.
  const goToLatest = useLatestCallback(goToFromGesture);
  const idle = celebratingId === null;
  const pagePans = React.useMemo(
    () =>
      Array.from({ length: count }, (_, at) =>
        Gesture.Pan()
          .enabled(at === index && count > 1 && idle && width > 0)
          .activeOffsetX([-12, 12])
          .failOffsetY([-12, 12])
          .onUpdate((event) => {
            'worklet';
            let dx = event.translationX;
            if ((index === 0 && dx > 0) || (index === count - 1 && dx < 0)) dx *= EDGE_RESIST;
            offset.value = -index * stride + dx;
            const from = pageHeights.value[index];
            const to = pageHeights.value[dx < 0 ? index + 1 : index - 1];
            if (from > 0 && to > 0 && stride > 0) pagerHeight.value = from + (to - from) * Math.min(1, Math.abs(dx) / stride);
          })
          .onEnd((event) => {
            'worklet';
            const dx = event.translationX;
            let target = index;
            if ((dx < -stride * TURN_AT || event.velocityX < -FLICK_VELOCITY) && dx < 0 && index < count - 1) target = index + 1;
            else if ((dx > stride * TURN_AT || event.velocityX > FLICK_VELOCITY) && dx > 0 && index > 0) target = index - 1;
            offset.value = withTiming(-target * stride, { duration: MOTION_DURATIONS_MS.base, easing: SWIFT_OUT });
            const settleTo = pageHeights.value[target];
            if (settleTo > 0) pagerHeight.value = withTiming(settleTo, { duration: MOTION_DURATIONS_MS.base, easing: SWIFT_OUT });
            if (target !== index) runOnJS(goToLatest)(target);
          })
      ),
    [count, index, idle, width, stride, offset, pageHeights, pagerHeight, goToLatest]
  );

  const wrapperStyle = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateX: shift.value }] }));
  const stripStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }));
  const heightStyle = useAnimatedStyle(() => (pagerHeight.value > 0 ? { height: pagerHeight.value } : {}));
  const inView = heights[ids[index]];
  React.useEffect(() => {
    pageHeights.value = ids.map((id) => heights[id] ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heights, idsKey, pageHeights]);
  React.useEffect(() => {
    if (!inView) return;
    pagerHeight.value = pagerHeight.value > 0 ? withTiming(inView, { duration: MOTION_DURATIONS_MS.base, easing: SWIFT_OUT }) : inView;
  }, [inView, pagerHeight]);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  if (count === 0) return null;

  const pagerPop = popPager;
  const openId = expandedId !== null && expandedId === ids[index] ? expandedId : null;

  const renderCard = (item: NowCardPagerItem, at: number) => {
    return (
      <NowCardFrame
        sectionId={item.sectionId}
        Icon={item.Icon}
        eyebrow={item.eyebrow}
        eyebrowTone={item.eyebrowTone}
        title={item.title}
        meta={item.meta}
        progress={item.progress}
        body={item.body}
        expanded={openId === item.id}
        onToggleExpanded={
          celebratingId !== null ? undefined : () => setExpandedId((open) => (open === item.id ? null : item.id))
        }
        onOpen={celebratingId !== null ? undefined : item.onOpen}
        onComplete={item.onComplete ? () => celebrate(item, at) : undefined}
        footer={item.footer}
        headGesture={width > 0 ? pagePans[at] : undefined}
        strip={pagerPop && count > 1 ? { index: at, count, onPick: (to) => celebratingId === null && goTo(to, 'button') } : undefined}
        // Content height only: no grow or flex-1. A grown card in a page
        // stretched by a taller neighbour drew a big empty gap above the
        // slider (Guy, Dec 5).
      />
    );
  };

  // Pop (Guy picked B, Dec 5): the pager is a strip of segments along the
  // card's top edge, one per card; no arrows or dots under it.
  const controls = (
    <PagerControls
      index={index}
      count={count}
      disabled={celebratingId !== null}
      onPrev={() => goTo(index - 1, 'button')}
      onNext={() => goTo(index + 1, 'button')}
    />
  );
  return (
    // Graphite's page rise moves the card as one part (theme kit page 'rise'); a plain View elsewhere.
    <ArriveView only="rise" className={cn('gap-2', className)} style={style}>
      <Animated.View onLayout={onLayout} style={[wrapperStyle, heightStyle]}>
        {width === 0 ? (
          renderCard(items[index], index)
        ) : (
          // An open card grows alone; its neighbours keep their own height
          // rather than stretching to match it.
          <Animated.View style={[{ flexDirection: 'row', gap: PAGE_GAP, alignItems: 'flex-start' }, stripStyle]}>
            {items.map((item, at) => (
              <View
                key={item.id}
                style={{ width }}
                onLayout={(e) => {
                  const h = Math.round(e.nativeEvent.layout.height);
                  setHeights((prev) => (prev[item.id] === h ? prev : { ...prev, [item.id]: h }));
                }}
                accessibilityElementsHidden={at !== index}
                importantForAccessibility={at === index ? 'auto' : 'no-hide-descendants'}
              >
                {renderCard(item, at)}
              </View>
            ))}
          </Animated.View>
        )}
      </Animated.View>
      {count > 1 && !pagerPop && controls}
    </ArriveView>
  );
}

/** Page dots with a chevron either side: where you are, and the tap path to turn (M3). */
function PagerControls({
  index,
  count,
  disabled,
  onPrev,
  onNext,
}: {
  index: number;
  count: number;
  disabled: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  const atStart = index === 0;
  const atEnd = index === count - 1;
  return (
    <View className="flex-row items-center justify-center gap-2">
      <Pressable
        onPress={onPrev}
        disabled={disabled || atStart}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Previous item"
        accessibilityState={{ disabled: disabled || atStart }}
        className={cn('h-7 w-7 items-center justify-center rounded-full active:bg-muted', atStart && 'opacity-30')}
      >
        <ChevronLeft size={16} className="text-muted-foreground" />
      </Pressable>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Up next"
        accessibilityValue={{ text: `${index + 1} of ${count}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          if (disabled) return;
          if (e.nativeEvent.actionName === 'increment') onNext();
          if (e.nativeEvent.actionName === 'decrement') onPrev();
        }}
        className="flex-row items-center gap-1.5 px-1"
      >
        {Array.from({ length: count }, (_, at) => (
          <View key={at} className={cn('h-1.5 w-1.5 rounded-full', at === index ? 'bg-foreground/70' : 'bg-foreground/20')} />
        ))}
      </View>
      <Pressable
        onPress={onNext}
        disabled={disabled || atEnd}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Next item"
        accessibilityState={{ disabled: disabled || atEnd }}
        className={cn('h-7 w-7 items-center justify-center rounded-full active:bg-muted', atEnd && 'opacity-30')}
      >
        <ChevronRight size={16} className="text-muted-foreground" />
      </Pressable>
    </View>
  );
}

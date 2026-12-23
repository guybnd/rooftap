// The page head (Guy picked A, 2026-12-23, HOUP-808): a page's name, its
// buttons and its lede, which shrink into a slim bar as the page scrolls. One
// part for every page; the numbers and paths are core page-head.ts (the
// picked mock's own). Web twin: apps/web/src/components/ui/page-head.tsx.
//
// The head is a still layer over the page's scroller, and the page leaves room
// for it at its top. So it never lags the scroll, a scroll nobody reported
// (Android clamping the offset when rows leave) can only leave it a little too
// open or shut, never in the middle of the page, and its buttons take presses
// however far the page has gone.
//
// A page never uses this file's fold by hand: the phone's PageList and
// PageScroll (apps/mobile/src/components/page-scroll.tsx) take the head as
// their `head` and give it the scroll.
import * as React from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { NO_HEAD_PLACE, PAGE_HEAD, pageHeadFoot, pageHeadLine, pageHeadProgress, pageHeadRange, popHeaderGroundFill, popPage, popTints, sectionHue, type PageHeadPlace } from '@homeup/core';
import { cn } from '../lib/cn';
import * as haptics from '../lib/haptics';
import { useThemeMaterial } from '../theme/theme-provider';
import { ArriveView } from './arrive';
import { HeroLede, type HeroLedeProps } from './hero-lede';
import { KitGround } from './kit-ground';
import { useGraffitiOn } from './page-graffiti';
import { HeadText, HeadView, PageHeadPartsContext, type PageHeadParts } from './page-head-parts';
import { useSectionId } from './section-glow';

/** The page's side margin, and the room between the status bar and the head. */
export const PAGE_HEAD_MARGIN = 16;

/** What a page's scroller gives its head. */
export interface PageFold {
  /** The page's scroll offset, updated on the UI thread. */
  scrollY: SharedValue<number>;
  /** The head's height changed: the page leaves this much room for it. */
  onHeight: (height: number) => void;
  toTop: () => void;
  /** The room between the head and the page's first block. */
  gap: number;
}

export const PageFoldContext = React.createContext<PageFold | null>(null);

export interface PageHeadProps extends Omit<HeroLedeProps, 'value' | 'size' | 'trailing'> {
  /** The page's name (a micro label), or what stands in its place (Documents' folder path), which draws itself through HeadView or HeadText as part 'fade'. */
  title?: React.ReactNode;
  /** The page's buttons. They stay on the folded bar. */
  actions?: React.ReactNode;
  /** The lede's number. Without one (an empty page) the head scrolls away with the page. */
  value?: React.ReactNode;
  /** Where the buttons sit: on the name's row, or on the lede's. */
  actionsBeside?: 'title' | 'lede';
  /** A lede of the page's own, in place of `value` (Costs, whose number opens the goal). It draws its pieces through HeadView. */
  lede?: React.ReactNode;
  /** A switch above the page's name. */
  above?: React.ReactNode;
  /** A switch between the page's name and the lede. */
  tabs?: React.ReactNode;
  /** The head's opacity while the page shows something over it (Groceries' search card). Only while the head is
   *  unfolded: once the bar folds, its ground must stay solid, so the head shows at full. */
  dim?: number;
}

/** A page's header: its name, buttons and lede, folding into a bar on scroll. */
export function PageHead({ title, actions, value, actionsBeside = 'title', above, tabs, lede: ownLede, className, dim, ...lede }: PageHeadProps) {
  const fold = React.useContext(PageFoldContext);
  // Out of a page scroller the head would lie still over the page and never fold.
  if (!fold && process.env.NODE_ENV !== 'production') throw new Error('PageHead goes in the `head` of PageList or PageScroll.');
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const host = React.useRef<View>(null);
  const num = useSharedValue<PageHeadPlace>(NO_HEAD_PLACE);
  const actionsX = useSharedValue(width - PAGE_HEAD_MARGIN);
  const headH = useSharedValue(0);
  const [tick, setTick] = React.useState(0);
  const status = insets.top;
  const still = useSharedValue(0);
  const scrollY = fold?.scrollY ?? still;
  const progress = useDerivedValue(() => pageHeadProgress(scrollY.value, pageHeadRange(num.value, status)), [scrollY, status]);

  // The page's room is set before the first frame draws: the layout is read in the same commit.
  const onHeight = fold?.onHeight;
  const height = React.useRef(0);
  const note = React.useCallback(
    (h: number) => {
      if (!h || h === height.current) return;
      height.current = h;
      headH.value = h;
      onHeight?.(h);
      setTick((n) => n + 1);
    },
    [onHeight, headH],
  );
  React.useLayoutEffect(() => {
    const me = host.current;
    me?.measureLayout?.(me, (_x, _y, _w, h) => note(h));
  }, [note]);

  // The ground and its line mount with the first scroll, not at rest (Speed Rules 4), and take presses once the bar is there.
  const [stage, setStage] = React.useState<0 | 1 | 2>(0);
  useAnimatedReaction(
    () => (progress.value > PAGE_HEAD.pressFrom ? 2 : progress.value > 0 ? 1 : 0),
    (now, was) => {
      if (now !== was && (now > 0 || was !== null)) runOnJS(setStage)(now === 0 ? 1 : (now as 1 | 2));
    },
    [],
  );
  // Pulled past its top the page takes the head down with it; a head with no number scrolls away.
  // A dim (Groceries' search card) holds while the head is unfolded, also after a scroll back to the top: the ground
  // is clear then. Once the bar folds, its ground must be solid, so the head shows at full.
  const pin = useAnimatedStyle(
    () => ({
      transform: [{ translateY: num.value.height > 0 ? Math.max(0, -scrollY.value) : -scrollY.value }],
      opacity: dim !== undefined && progress.value <= 0 ? dim : 1,
    }),
    [scrollY, dim],
  );

  const parts = React.useMemo<PageHeadParts>(() => ({ host, progress, status, num, actionsX, tick, folded: stage === 2 }), [progress, status, num, actionsX, tick, stage]);
  const buttons = actions ? (
    <HeadView part="actions" className="shrink-0 flex-row items-center gap-2" pointerEvents="box-none">
      {actions}
    </HeadView>
  ) : null;
  const onTitleRow = actionsBeside === 'title' ? buttons : null;
  const inline = lede.layout === 'inline';
  const hero = value !== undefined && value !== null ? <HeroLede value={value} pointerEvents={inline ? 'box-none' : 'none'} {...lede} trailing={inline && !onTitleRow ? buttons : undefined} /> : ownLede;

  return (
    <PageHeadPartsContext.Provider value={parts}>
      <Animated.View
        ref={host}
        pointerEvents="box-none"
        onLayout={(e) => note(e.nativeEvent.layout.height)}
        className={cn('gap-4', className)}
        style={[styles.head, { paddingTop: insets.top + PAGE_HEAD_MARGIN }, pin]}
      >
        {stage > 0 ? <PageHeadGround progress={progress} num={num} headH={headH} gap={fold?.gap ?? 0} status={status} onPress={stage === 2 ? fold?.toTop : undefined} /> : null}
        {above ? <HeadView part="fade">{above}</HeadView> : null}
        {title || onTitleRow ? (
          <ArriveView className="flex-row items-center justify-between gap-3" pointerEvents="box-none">
            {typeof title === 'string' ? (
              <HeadText part="fade" numberOfLines={1} className="min-w-0 shrink text-micro-label uppercase text-muted-foreground">
                {title}
              </HeadText>
            ) : (
              title
            )}
            {onTitleRow}
          </ArriveView>
        ) : null}
        {tabs ? <HeadView part="fade">{tabs}</HeadView> : null}
        {hero && !inline && !onTitleRow && buttons ? (
          <View className="flex-row items-end justify-between gap-3" pointerEvents="box-none">
            <View className="shrink" pointerEvents="box-none">
              {hero}
            </View>
            {buttons}
          </View>
        ) : (
          hero
        )}
      </Animated.View>
    </PageHeadPartsContext.Provider>
  );
}

/**
 * The page's own ground behind the folding head, and the line under the bar. It is as tall as the window and slides:
 * its foot is the head's foot, so a scroll frame lays nothing out (HOUP-992).
 */
function PageHeadGround({ progress, num, headH, gap, status, onPress }: { progress: SharedValue<number>; num: SharedValue<PageHeadPlace>; headH: SharedValue<number>; gap: number; status: number; onPress?: () => void }) {
  const material = useThemeMaterial();
  const { pop, look } = material;
  const lit = !pop && material.kit.ground != null;
  const sectionId = useSectionId() ?? 'home';
  const doodles = useGraffitiOn();
  const windowH = useWindowDimensions().height;
  // A plain Pop ground is the page's own colour, so it shows at once (the mock). Over doodles or a glow it fills in over the first quarter, as Home's does.
  const fills = !pop || doodles;
  const move = useAnimatedStyle(() => {
    const p = progress.value;
    return { opacity: p <= 0 ? 0 : fills ? popHeaderGroundFill(p) : 1, transform: [{ translateY: pageHeadFoot(p, num.value, status, headH.value + gap) - windowH }] };
  }, [status, fills, windowH, gap]);
  const back = useAnimatedStyle(() => ({ transform: [{ translateY: windowH - pageHeadFoot(progress.value, num.value, status, headH.value + gap) }] }), [status, windowH, gap]);
  const line = useAnimatedStyle(() => ({ opacity: pageHeadLine(progress.value) }));
  return (
    <Animated.View
      pointerEvents={onPress ? 'auto' : 'none'}
      className={pop ? undefined : 'bg-background'}
      style={[styles.ground, pop ? { backgroundColor: popTints(popPage(sectionHue(sectionId), look)).ground } : null, { height: windowH }, move]}
    >
      {/* Graphite: the page's lit ground again from the top of the screen, so the light runs on with no line where it ends (HOUP-763). */}
      {lit ? (
        <Animated.View pointerEvents="none" style={[styles.top, { height: windowH }, back]}>
          <KitGround />
        </Animated.View>
      ) : null}
      <Animated.View pointerEvents="none" className={pop ? undefined : 'bg-border'} style={[styles.line, pop ? { height: PAGE_HEAD.line.px, backgroundColor: look.line } : { height: 1 }, line]} />
      {onPress ? (
        <Pressable
          onPress={() => {
            haptics.tick();
            onPress();
          }}
          accessibilityRole="button"
          accessibilityLabel="Back to the top"
          style={[styles.foot, { height: PAGE_HEAD.barPx }]}
        />
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  head: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, paddingHorizontal: PAGE_HEAD_MARGIN },
  ground: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  line: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});

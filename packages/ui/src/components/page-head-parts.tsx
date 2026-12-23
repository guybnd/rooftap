// The moving parts of a page's folding header (page-head.tsx, core
// page-head.ts). HeroLede draws its number, label and caption through these,
// so any lede inside a PageHead folds with it, and a lede anywhere else (a
// sheet, a detail page) draws plain views with no animated hooks.
import * as React from 'react';
import { Pressable, Text as RNText, View, type PressableProps, type TextProps, type ViewProps } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { NO_HEAD_PLACE, pageHeadGone, pageHeadMove, type PageHeadPart, type PageHeadPlace } from '@homeup/core';
import { usePopBlockInk } from '../theme/pop-ink';
import { Text } from './text';

export interface PageHeadParts {
  /** The head's view, to measure parts against. */
  host: React.RefObject<View | null>;
  /** How far the head is folded, 0 to 1. */
  progress: SharedValue<number>;
  /** The status bar's foot, in the head's px. */
  status: number;
  /** The number's box at rest: the label ends beside it. */
  num: SharedValue<PageHeadPlace>;
  /** Where the buttons start (or the page's right margin): the room for the label. */
  actionsX: SharedValue<number>;
  /** Bumped when the head's layout changes, so every part measures again. */
  tick: number;
  /** The bar is there: the number and its label stand on it, and a press on them goes to the bar (back to the top). */
  folded: boolean;
}

export const PageHeadPartsContext = React.createContext<PageHeadParts | null>(null);

/** A faded part is made this small, so it takes no touches (as in pop-shrink-header.tsx: no render mid-scroll, and never moved off the screen). */
const GONE_SCALE = 0.001;
const ORIGIN = { transformOrigin: 'left top' } as const;

function useHeadPart(head: PageHeadParts, part: PageHeadPart) {
  const ref = React.useRef<View>(null);
  const place = useSharedValue<PageHeadPlace>(NO_HEAD_PLACE);
  const { host, progress, status, num, actionsX, tick } = head;
  const measure = React.useCallback(() => {
    const box = host.current;
    if (!box || !ref.current) return;
    // The layout, not the transforms, so it is the part's place at rest.
    ref.current.measureLayout(box, (x, y, width, height) => {
      place.value = { x, y, width, height };
      if (part === 'num') num.value = { x, y, width, height };
      if (part === 'actions') actionsX.value = x;
    });
  }, [host, num, part, place, actionsX]);
  React.useEffect(measure, [measure, tick]);
  // A number that leaves (an empty page) must not keep the head folding.
  React.useEffect(() => {
    if (part !== 'num') return;
    return () => {
      num.value = NO_HEAD_PLACE;
    };
  }, [part, num]);
  const move = useAnimatedStyle(() => {
    const ctx = { status, num: num.value, actionsX: actionsX.value };
    const p = progress.value;
    const m = pageHeadMove(part, p, place.value, ctx);
    const gone = pageHeadGone(part, p, place.value, ctx);
    return { opacity: m.opacity, transform: [{ translateX: m.x }, { translateY: m.y }, { scale: gone ? GONE_SCALE : m.scale }] };
  }, [part, status]);
  return { ref, measure, move };
}

/** True once the head is a bar (false outside a head). A lede of a page's own stops taking presses then: a press on the bar goes back to the top. */
export function usePageHeadFolded(): boolean {
  return React.useContext(PageHeadPartsContext)?.folded ?? false;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const AnimatedText = Animated.createAnimatedComponent(Text);

export interface HeadViewProps extends ViewProps {
  part: PageHeadPart | null;
  /** The part is pressed as one (Costs' number opens the goal). It is one view, not a Pressable inside another. */
  onPress?: PressableProps['onPress'];
}

/** A view that folds with the page's head as `part`. Outside a head, or with no part, a plain View. */
export function HeadView({ part, ...props }: HeadViewProps) {
  const head = React.useContext(PageHeadPartsContext);
  if (!head || !part) return props.onPress ? <Pressable {...(props as PressableProps)} /> : <View {...props} />;
  return <FoldingView head={head} part={part} {...props} />;
}

function FoldingView({ head, part, style, onLayout, ...props }: HeadViewProps & { head: PageHeadParts; part: PageHeadPart }) {
  const { ref, measure, move } = useHeadPart(head, part);
  const Box = (props.onPress ? AnimatedPressable : Animated.View) as typeof Animated.View;
  return (
    <Box
      ref={ref}
      onLayout={(e) => {
        measure();
        onLayout?.(e);
      }}
      {...props}
      pointerEvents={head.folded && (part === 'num' || part === 'label') ? 'none' : props.pointerEvents}
      style={[style, ORIGIN, move]}
    />
  );
}

/** A line of words that folds with the page's head as `part`, one view with no wrapper. Outside a head, a plain Text. */
export function HeadText({ part, ...props }: TextProps & { part: PageHeadPart }) {
  const head = React.useContext(PageHeadPartsContext);
  return head ? <FoldingText head={head} part={part} {...props} /> : <Text {...props} />;
}

/** HeadText for HeroLede, whose words are React Native's own Text. */
export function LedeText({ part, style: own, ...props }: TextProps & { part: PageHeadPart }) {
  const head = React.useContext(PageHeadPartsContext);
  const blockInk = usePopBlockInk(props.className);
  const style = blockInk ? [blockInk, own] : own;
  return head ? <FoldingText plain head={head} part={part} style={style} {...props} /> : <RNText style={style} {...props} />;
}

function FoldingText({ head, part, plain, style, onLayout, ...props }: TextProps & { head: PageHeadParts; part: PageHeadPart; plain?: boolean }) {
  const { ref, measure, move } = useHeadPart(head, part);
  const Words = (plain ? Animated.Text : AnimatedText) as typeof Animated.Text;
  return (
    <Words
      ref={ref as unknown as React.Ref<RNText>}
      onLayout={(e) => {
        measure();
        onLayout?.(e);
      }}
      {...props}
      style={[style, ORIGIN, move]}
    />
  );
}

/** Wraps something with no box of its own to fold it with the page's head. Outside a head it draws no view. */
export function HeadWrap({ part, children }: { part: PageHeadPart; children: React.ReactNode }) {
  const head = React.useContext(PageHeadPartsContext);
  return head ? <FoldingView head={head} part={part}>{children}</FoldingView> : <>{children}</>;
}

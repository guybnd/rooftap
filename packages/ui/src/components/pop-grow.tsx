// Pop motion, round 2 "roof" (picked A): the roof + button unfolds into the
// Add sheet. BottomSheet draws the grow (core pop-grow.ts, the mock's
// openSheet); these two pieces let a sheet's own content take part in it:
//   - PopGrowBadge: where the + lands, the round roof badge in the sheet's
//     head. A copy of the + flies into it while the sheet grows (and back out
//     while it closes); the badge shows once the grow rests.
//   - PopGrowTile: the sheet's blocks pop in one after the other as it grows
//     out of the + (the mock's tiles: opacity and scale 0.74 to 1).
// Both are plain views when the sheet did not grow out of the +.
import * as React from 'react';
import { type View, type ViewProps } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { popGrowTile } from '@homeup/core';

export interface PopGrowState {
  /** The grow, 0 the + and 1 the sheet. */
  p: SharedValue<number>;
  /** 1 while the grow moves (opening, a drag, closing). */
  active: SharedValue<number>;
  /** 1 while this sheet is grown out of the + button. */
  fab: SharedValue<number>;
  /** The badge registers here; the sheet measures where it rests. */
  badge: React.MutableRefObject<View | null>;
  onBadgeLayout: () => void;
}

export const PopGrowContext = React.createContext<PopGrowState | null>(null);

/** Where the roof + lands in a sheet's head. Hidden while the flying copy is on its way. */
export function PopGrowBadge({ children, style, onLayout, ...props }: ViewProps) {
  const grow = React.useContext(PopGrowContext);
  // Only the shared values go into the worklet: the context also holds a view ref and a function,
  // which cannot be copied to the UI thread ("Cannot copy value of type ReactNativeElement").
  const fab = grow?.fab;
  const active = grow?.active;
  const hidden = useAnimatedStyle(() => ({ opacity: fab && active && fab.value && active.value ? 0 : 1 }));
  return (
    <Animated.View
      ref={grow ? (grow.badge as React.MutableRefObject<Animated.View | null>) : undefined}
      onLayout={(e) => {
        grow?.onBadgeLayout();
        onLayout?.(e);
      }}
      {...props}
      style={[style, hidden]}
    >
      {children}
    </Animated.View>
  );
}

/** Block `index` of a sheet that grows out of the roof +: it pops in after the ones before it. */
export function PopGrowTile({ index, children, style, ...props }: ViewProps & { index: number }) {
  const grow = React.useContext(PopGrowContext);
  // Only the shared values go into the worklet (see PopGrowBadge).
  const fab = grow?.fab;
  const active = grow?.active;
  const p = grow?.p;
  const tile = useAnimatedStyle(() => {
    if (!fab || !active || !p || !fab.value || !active.value) return { opacity: 1, transform: [{ scale: 1 }] };
    const t = popGrowTile(index, p.value);
    return { opacity: t.opacity, transform: [{ scale: t.scale }] };
  });
  return (
    <Animated.View {...props} style={[style, tile]}>
      {children}
    </Animated.View>
  );
}

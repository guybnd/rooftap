// Pop's tab sweep on the bar itself (Guy's pick "tabs" A, Dec 7 2026): the
// marker is dragged across the bar to the tapped tab and the bar takes the
// new page's colour from under it. The page's own sweep is a separate move,
// which the animation setting can switch off; this one always runs, because
// it IS the bar's answer to the tap.
//
// The tab boxes come from the bar's own `slots` measurements, so nothing here
// measures anything of its own.
import * as React from 'react';
import { View } from 'react-native';
import Animated, { interpolateColor, runOnJS, useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import { POP_TABS } from '@homeup/core';
import { useStillMotion } from '@homeup/ui';

export interface SweepBox {
  /** The tab's middle and width, in the bar's own coordinates. */
  cx: number;
  width: number;
}

interface Props {
  /** Where the marker was, and where the tap sends it. Null while nothing moves. */
  from: SweepBox | null;
  to: SweepBox | null;
  /** The marker colour, and the bar colour the new page brings. */
  mark: string;
  fill: string;
  /** Changes once per tap, so the same pair of tabs sweeps again. */
  run: number;
}

// The mock's curves: `out` for the leading edge and the flood, `io` for the trailing edge.
const OUT = Easing.bezier(0.16, 1, 0.3, 1);
const SMEAR_EASE = Easing.linear;
const easeOut = Easing.bezierFn(0.16, 1, 0.3, 1);
const easeInOut = Easing.bezierFn(0.45, 0, 0.55, 1);
const lerp = (a: number, b: number, t: number): number => {
  'worklet';
  return a + (b - a) * t;
};

type Sweep = { from: SweepBox; to: SweepBox; mark: string; fill: string; run: number };

export function PopTabSweep({ from, to, mark, fill, run }: Props) {
  const still = useStillMotion();
  // The colours the bar wore before the tap, and the sweep under way. Both
  // are set while drawing, so the very frame that brings the new colours
  // already has the old bar colour laid over them: the new colour is only
  // ever seen growing out from under the tapped tab.
  const [seen, setSeen] = React.useState({ run, mark, fill });
  const [sweep, setSweep] = React.useState<Sweep | null>(null);
  if (run !== seen.run) {
    setSeen({ run, mark, fill });
    setSweep(still || !from || !to ? null : { from, to, mark: seen.mark, fill: seen.fill, run });
  } else if (!sweep && (mark !== seen.mark || fill !== seen.fill)) {
    setSeen({ run, mark, fill });
  }
  const done = React.useCallback((ran: number) => setSweep((was) => (was && was.run === ran ? null : was)), []);
  if (!sweep) return null;
  return <Sweeping key={sweep.run} sweep={sweep} mark={mark} fill={fill} onDone={done} />;
}

/** One sweep. It mounts at its first frame (nothing grown, nothing dragged) and takes itself away when the flood has filled the bar. */
function Sweeping({ sweep, mark, fill, onDone }: { sweep: Sweep; mark: string; fill: string; onDone: (run: number) => void }) {
  const t = useSharedValue(0);
  const flood = useSharedValue(0);
  React.useEffect(() => {
    t.value = withTiming(1, { duration: POP_TABS.smearMs, easing: SMEAR_EASE });
    flood.value = withTiming(1, { duration: POP_TABS.floodMs, easing: OUT }, () => runOnJS(onDone)(sweep.run));
    // Once, as it mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const smear = useAnimatedStyle(() => {
    const dir = sweep.to.cx >= sweep.from.cx ? 1 : -1;
    const lead0 = sweep.from.cx + (dir * sweep.from.width) / 2;
    const lead1 = sweep.to.cx + (dir * sweep.to.width) / 2;
    const tail0 = sweep.from.cx - (dir * sweep.from.width) / 2;
    const tail1 = sweep.to.cx - (dir * sweep.to.width) / 2;
    const lead = lerp(lead0, lead1, easeOut(Math.min(1, t.value / POP_TABS.leadBy)));
    const tail = lerp(tail0, tail1, easeInOut(Math.max(0, Math.min(1, (t.value - POP_TABS.tailFrom) / (1 - POP_TABS.tailFrom)))));
    return {
      opacity: t.value < 1 ? 1 : 0,
      left: Math.min(lead, tail),
      width: Math.abs(lead - tail),
      backgroundColor: interpolateColor(Math.min(1, t.value / POP_TABS.colourBy), [0, 1], [sweep.mark, mark]),
    };
  }, [sweep, mark]);

  const floodStyle = useAnimatedStyle(() => ({ transform: [{ scale: Math.max(0.001, flood.value) }] }));

  const r = POP_TABS.floodPx;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 24, overflow: 'hidden' }}>
      {/* The bar as it was: the bar itself already wears the new page's colour. */}
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: sweep.fill }} />
      {/* The bar's new colour, out from under the tapped tab. */}
      <Animated.View
        style={[
          { position: 'absolute', top: '50%', left: sweep.to.cx - r, marginTop: -r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: fill },
          floodStyle,
        ]}
      />
      {/* The marker, dragged across. */}
      <Animated.View style={[{ position: 'absolute', top: 10, height: 26, borderRadius: 6 }, smear]} />
    </View>
  );
}

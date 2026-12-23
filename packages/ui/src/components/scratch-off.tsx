// Check-off (Guy's pick C, Dec 6): a ticked item dims and gets one thin pen
// line through the middle of its small letters, so the words stay readable
// (the old two rough strokes cut through the tops of the letters). A fresh
// tick draws the line; an item that was already done shows it still. The
// row adds a DoneStamp while the item waits in place. Timings: core
// DONE_LINE. Web twin: apps/web/src/app/globals.css `.scratch-off`.
import * as React from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { DONE_LINE, DONE_TEXT_OPACITY, GRAPHITE_DONE } from '@homeup/core';
import { useThemeMaterial, useStillMotion } from '../theme/theme-provider';
import { usePopInk } from '../theme/sketch';
import { PopOnBlockContext } from '../theme/pop-ink';

/**
 * True inside a ticked ScratchOff: a row title there keeps to one line, so the
 * one done line runs through its words (HOUP-924; ListItemTitle reads it).
 */
export const ScratchOffDoneContext = React.createContext(false);

export function ScratchOff({ done, animate, color, children }: { done: boolean; animate: boolean; color?: string; children: React.ReactNode }) {
  const material = useThemeMaterial();
  const ink = usePopInk();
  const still = useStillMotion();
  const onBlock = React.useContext(PopOnBlockContext);
  const { look } = material;
  // Theme kit `done: 'flare'` (Graphite): the words fade to .55 over the sink's 300 ms and the strike draws in 260 ms.
  const flare = material.kit.done === 'flare';
  // The line takes the text's colour: ink on light fills and bright blocks,
  // white on a night panel.
  const stroke = color ?? (material.pop ? (onBlock ? ink : material.look.text) : material.scheme === 'dark' ? 'rgba(255,255,255,0.85)' : 'rgba(22,22,22,0.8)');
  return (
    <View style={{ position: 'relative', minWidth: 0, flexShrink: 1, alignSelf: 'flex-start' }}>
      <ScratchOffDoneContext.Provider value={done}>
        {flare ? (
          <SinkText done={done} play={animate && !still}>
            {children}
          </SinkText>
        ) : (
          <View style={done ? { opacity: DONE_TEXT_OPACITY } : undefined}>{children}</View>
        )}
      </ScratchOffDoneContext.Provider>
      {done ? <Line play={animate && !still} color={stroke} drawMs={flare ? GRAPHITE_DONE.strikeMs : DONE_LINE.drawMs} /> : null}
    </View>
  );
}

function SinkText({ done, play, children }: { done: boolean; play: boolean; children: React.ReactNode }) {
  const { textTo, ms } = GRAPHITE_DONE.sink;
  const fade = useSharedValue(done ? textTo : 1);
  React.useEffect(() => {
    const to = done ? textTo : 1;
    fade.value = play ? withTiming(to, { duration: ms, easing: Easing.out(Easing.quad) }) : to;
  }, [done, play, fade, textTo, ms]);
  const style = useAnimatedStyle(() => ({ opacity: fade.value }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

// A done row that is not drawing its strike right now (most of a Completed
// list) gets a plain line: no shared value and no worklet per row (Pop batch 4).
function Line({ play, color, drawMs }: { play: boolean; color: string; drawMs: number }) {
  // Decided when the line mounts, as before: a line that mounted still never
  // draws again, and one that mounted drawing finishes its draw.
  const [draw] = React.useState(play);
  return draw ? <DrawLine color={color} drawMs={drawMs} /> : <View pointerEvents="none" style={[lineStyle(color), STILL_LINE]} />;
}

const STILL_LINE = { transform: [{ rotate: '-0.6deg' }, { scaleX: 1 }] } as const;

function lineStyle(color: string) {
  return {
    position: 'absolute',
    top: `${DONE_LINE.top * 100}%`,
    left: -2,
    right: -2,
    height: DONE_LINE.thickness,
    marginTop: -DONE_LINE.thickness / 2,
    borderRadius: DONE_LINE.thickness,
    backgroundColor: color,
    opacity: 0.8,
    transformOrigin: 'left',
  } as const;
}

function DrawLine({ color, drawMs }: { color: string; drawMs: number }) {
  const progress = useSharedValue(0);
  React.useEffect(() => {
    progress.value = withTiming(1, { duration: drawMs, easing: Easing.out(Easing.quad) });
  }, [progress, drawMs]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: '-0.6deg' }, { scaleX: progress.value }] }));
  return <Animated.View pointerEvents="none" style={[lineStyle(color), style]} />;
}

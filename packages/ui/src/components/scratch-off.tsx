// Guy, Dec 5: a ticked checklist item is scratched off like a marker pass:
// two rough strokes drawn across the label one after the other, in opposite
// directions, quick (Pop's pen timing, core POP_PEN_*). An item that was
// already done shows the strokes still. Web twin: apps/web/src/components/scratch-off.tsx.
import * as React from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming, Easing } from 'react-native-reanimated';
import { POP_PEN_LINE_MS, POP_PEN_STAGGER_MS } from '@homeup/core';
import { useThemeMaterial, useStillMotion } from '../theme/theme-provider';
import { usePopInk } from '../theme/sketch';
import { PopOnBlockContext } from '../theme/pop-ink';

const LINES = [
  { top: '38%', height: 3, rotate: '-2.5deg', from: 'left' as const, inset: -3 },
  { top: '56%', height: 2.5, rotate: '1.8deg', from: 'right' as const, inset: 2 },
];

export function ScratchOff({ done, animate, color, children }: { done: boolean; animate: boolean; color?: string; children: React.ReactNode }) {
  const material = useThemeMaterial();
  const ink = usePopInk();
  const still = useStillMotion();
  const onBlock = React.useContext(PopOnBlockContext);
  const night = material.scheme === 'dark';
  // The strokes take the text's colour: ink on light fills and bright
  // blocks, white on a night panel.
  const stroke = color ?? (material.pop ? (night && !onBlock ? '#FFFFFF' : ink) : night ? 'rgba(255,255,255,0.85)' : 'rgba(22,22,22,0.8)');
  return (
    <View style={{ position: 'relative', minWidth: 0, flexShrink: 1 }}>
      {children}
      {done
        ? LINES.map((line, n) => <Stroke key={n} line={line} index={n} play={animate && !still} color={stroke} />)
        : null}
    </View>
  );
}

function Stroke({ line, index, play, color }: { line: (typeof LINES)[number]; index: number; play: boolean; color: string }) {
  const progress = useSharedValue(play ? 0 : 1);
  React.useEffect(() => {
    if (!play) return;
    progress.value = withDelay(index * POP_PEN_STAGGER_MS, withTiming(1, { duration: POP_PEN_LINE_MS + 40, easing: Easing.out(Easing.quad) }));
  }, [play, index, progress]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: line.rotate }, { scaleX: progress.value }] }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          top: line.top as `${number}%`,
          left: line.inset,
          right: -line.inset,
          height: line.height,
          borderRadius: line.height,
          backgroundColor: color,
          opacity: 0.88,
          transformOrigin: line.from === 'left' ? 'left' : 'right',
        },
        style,
      ]}
    />
  );
}

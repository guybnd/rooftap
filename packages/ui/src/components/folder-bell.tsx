// The bell on a folder card whose next file expires soon (HOUP-1137, Guy's
// extra 5 of Dec 23 2026). It rings once for each date, then it is a still
// drawing. Core FOLDER_BELL has the numbers. Web twin:
// apps/web/src/components/ui/folder-bell.tsx.
import * as React from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { BUTTON_TONES, FOLDER_BELL, folderBellTilt, ringsFolderBell } from '@homeup/core';
import { Bell } from '../icons';
import { usePopPage } from '../theme/sketch';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';

const { size, right, top, line, glyph, swingMs, restMs } = FOLDER_BELL;
const PLACE: ViewStyle = { position: 'absolute', right, top };
const DISC: ViewStyle = { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' };
const SWING = { duration: swingMs, easing: Easing.linear };

export function FolderBell({ id, expires }: { id: string; expires: string }) {
  const still = useStillMotion();
  const [rings, setRings] = React.useState(false);
  React.useEffect(() => {
    if (!still && ringsFolderBell(id, expires)) setRings(true);
  }, [id, expires, still]);
  const { pop, look } = useThemeMaterial();
  const { tints } = usePopPage();
  const bell = (
    <View className={pop ? undefined : BUTTON_TONES.default.box} style={[DISC, pop ? { backgroundColor: tints.main, borderWidth: line, borderColor: look.ink } : null]}>
      <Bell size={glyph} strokeWidth={2.4} {...(pop ? { color: look.ink } : { className: BUTTON_TONES.default.text })} />
    </View>
  );
  // At rest it runs no animation hook.
  return rings ? <Ringing onRung={() => setRings(false)}>{bell}</Ringing> : <View style={PLACE}>{bell}</View>;
}

function Ringing({ onRung, children }: { onRung: () => void; children: React.ReactNode }) {
  const p = useSharedValue(0);
  React.useEffect(() => {
    p.value = withSequence(withTiming(1, SWING), withDelay(restMs, withTiming(0, { duration: 0 })), withTiming(1, SWING, (done) => {
      'worklet';
      if (done) runOnJS(onRung)();
    }));
    // Mounted for one ring.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${folderBellTilt(p.value)}deg` }] }));
  return <Animated.View style={[PLACE, style]}>{children}</Animated.View>;
}

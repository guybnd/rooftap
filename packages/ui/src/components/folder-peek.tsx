// Hold a folder to look inside (HOUP-1135, Guy's pick x3 of Dec 23 2026): the
// page dims, the folder opens and its newest files fan out while the finger is
// down. FolderDragArea (folder-drag.tsx) opens and closes it; FolderDragHost
// draws this over the app, and nothing at rest. The numbers and sums are
// core's folder-peek.ts. Web twin: apps/web components/ui/folder-peek.tsx.
import * as React from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { FOLDER_FLIGHT, FOLDER_PEEK, FOLDER_PIVOT, folderPeek, gulpAt, peekPose, springPhysics, type FileFace, type PeekFan, type PeekSession } from '@homeup/core';
import { useThemeMaterial } from '../theme/theme-provider';
import { FOLDER_CARD_CORNERS, FileCardFace, useFloatStyle } from './folder-dock';
import { FolderMotionPicture } from './folder-motion';
import { Text } from './text';

const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
const IN = springPhysics(FOLDER_PEEK.in);
const OUT = springPhysics(FOLDER_PEEK.out);
const EASE_OUT = Easing.out(Easing.quad);

export function FolderPeek() {
  const session = folderPeek.useSession();
  return session && <PeekLayer key={session.id} session={session} />;
}

function PeekLayer({ session }: { session: PeekSession }) {
  const { folder, picture, files, line, fan, away } = session;
  const { scheme } = useThemeMaterial();
  const { scrim } = FOLDER_PEEK;
  const dim = useSharedValue(0);
  const gulp = useSharedValue(0);
  React.useEffect(() => {
    dim.value = withTiming(away ? 0 : 1, { duration: away ? scrim.outMs : scrim.inMs, easing: EASE_OUT });
    if (away) gulp.value = withDelay(scrim.outMs, withTiming(1, { duration: FOLDER_FLIGHT.squashMs, easing: Easing.linear }));
  }, [away, dim, gulp, scrim]);
  const shade = useAnimatedStyle(() => ({ opacity: dim.value * FOLDER_PEEK.scrim.opacity }));
  const swallow = useAnimatedStyle(() => {
    const { x, y } = gulpAt(gulp.value);
    return { transform: [{ scaleX: x }, { scaleY: y }] };
  });
  return (
    <View pointerEvents="none" style={FILL} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[FILL, { backgroundColor: scheme === 'dark' ? scrim.dark : scrim.light }, shade]} />
      {/* A folder that was picked up is in the hand now. */}
      {away !== 'taken' && (
        <Animated.View style={[{ position: 'absolute', left: picture.x, top: picture.y, width: picture.w, height: picture.h, transformOrigin: ['50%', picture.h * FOLDER_PIVOT.picture, 0] }, swallow]}>
          <FolderMotionPicture icon={folder.icon} colour={folder.colour} filled={folder.filled} place={`k:${folder.id}`} size={picture.w} open={!away} />
        </Animated.View>
      )}
      {/* The first card is drawn last, on top. */}
      {fan.to.map((_, i) => fan.to.length - 1 - i).map((i) => <PeekCard key={i} index={i} fan={fan} file={files[i]} line={line} away={!!away} />)}
    </View>
  );
}

function PeekCard({ index, fan, file, line, away }: { index: number; fan: PeekFan; file: FileFace | undefined; line: string; away: boolean }) {
  const { card, staggerMs } = FOLDER_PEEK;
  const float = useFloatStyle(FOLDER_CARD_CORNERS);
  const v = useSharedValue(0);
  React.useEffect(() => {
    v.value = away ? withSpring(0, OUT) : withDelay(index * staggerMs, withSpring(1, IN));
  }, [away, index, staggerMs, v]);
  const { from } = fan;
  const to = fan.to[index];
  const move = useAnimatedStyle(() => {
    const pose = peekPose(from, to, v.value);
    return { opacity: pose.opacity, transform: [{ translateX: pose.x }, { translateY: pose.y }, { rotate: `${pose.lean}deg` }, { scale: pose.scale }] };
  }, [from, to]);
  return (
    <Animated.View className={float.className} style={[float.style, { position: 'absolute', left: -card.width / 2, top: -card.height / 2, width: card.width, height: card.height }, move]}>
      {file ? (
        <FileCardFace item={file} />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text className="text-muted-foreground" style={{ fontSize: 14 }}>
            {line}
          </Text>
        </View>
      )}
    </Animated.View>
  );
}

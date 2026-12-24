// Hold a target to look inside (HOUP-1135, HOUP-1196, Guy's pick x3 of Dec 23
// 2026): the page dims, the target opens and what is in it fans out. The card
// under the finger stands out. CarryArea (carry.tsx) opens and closes it and has
// every touch, CarryHost draws this over the app, and nothing at rest. The numbers and sums are core's
// look-inside.ts. Web twin: apps/web components/ui/look-inside.tsx.
import * as React from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { CARRY_FLIGHT, LOOK_INSIDE, CARRY_PIVOT, lookInside, gulpAt, peekPose, springPhysics, type LookInsideSession, type PeekFan } from '@homeup/core';
import { peekStage } from '../lib/carry-stage';
import { useThemeMaterial } from '../theme/theme-provider';
import { CARRY_CARD_CORNERS, CarryCardFace, useFloatStyle } from './carry-dock';
import { Text } from './text';

const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
const IN = springPhysics(LOOK_INSIDE.in);
const OUT = springPhysics(LOOK_INSIDE.out);
const EASE_OUT = Easing.out(Easing.quad);
const ACTIVATE = [{ name: 'activate' }];

/** `onOpen`: a screen reader opened a card of the fan. */
export function LookInside({ onOpen }: { onOpen: (key: string) => void }) {
  const session = lookInside.useSession();
  return session && <PeekLayer key={session.id} session={session} onOpen={onOpen} />;
}

function PeekLayer({ session, onOpen }: { session: LookInsideSession; onOpen: (key: string) => void }) {
  const { target, picture, items, line, fan, waits, away, out } = session;
  const { scheme } = useThemeMaterial();
  const { scrim } = LOOK_INSIDE;
  const dim = useSharedValue(0);
  const gulp = useSharedValue(0);
  React.useEffect(() => {
    dim.value = withTiming(away ? 0 : 1, { duration: away ? scrim.outMs : scrim.inMs, easing: EASE_OUT });
    if (away) gulp.value = withDelay(scrim.outMs, withTiming(1, { duration: CARRY_FLIGHT.squashMs, easing: Easing.linear }));
  }, [away, dim, gulp, scrim]);
  const shade = useAnimatedStyle(() => ({ opacity: dim.value * LOOK_INSIDE.scrim.opacity }));
  const swallow = useAnimatedStyle(() => {
    const { x, y } = gulpAt(gulp.value);
    return { transform: [{ scaleX: x }, { scaleY: y }] };
  });
  return (
    <View pointerEvents="none" style={FILL} accessibilityElementsHidden={!waits} importantForAccessibility={waits ? 'auto' : 'no-hide-descendants'}>
      <Animated.View style={[FILL, { backgroundColor: scheme === 'dark' ? scrim.dark : scrim.light }, shade]} />
      {/* A target that was picked up is in the hand now. */}
      {away !== 'taken' && (
        <Animated.View style={[{ position: 'absolute', left: picture.x, top: picture.y, width: picture.w, height: picture.h, transformOrigin: ['50%', picture.h * CARRY_PIVOT.picture, 0] }, swallow]}>
          {target.picture({ place: `k:${target.id}`, size: picture.w, open: !away })}
        </Animated.View>
      )}
      {/* The first card is drawn last, on top. One that was taken out is in the hand. */}
      {fan.to.map((_, i) => fan.to.length - 1 - i).map((i) => (out && items[i]?.key === out ? null : <PeekCard key={i} index={i} fan={fan} item={items[i]} line={line} away={!!away} onOpen={onOpen} />))}
    </View>
  );
}

function PeekCard({ index, fan, item, line, away, onOpen }: { index: number; fan: PeekFan; item: LookInsideSession['items'][number] | undefined; line: string; away: boolean; onOpen: (key: string) => void }) {
  const { card, staggerMs, under: mark } = LOOK_INSIDE;
  const [{ under }] = React.useState(peekStage);
  const float = useFloatStyle(CARRY_CARD_CORNERS);
  const v = useSharedValue(0);
  React.useEffect(() => {
    v.value = away ? withSpring(0, OUT) : withDelay(index * staggerMs, withSpring(1, IN));
  }, [away, index, staggerMs, v]);
  const { from } = fan;
  const to = fan.to[index];
  const on = useDerivedValue(() => withTiming(under.value === index ? 1 : 0, { duration: mark.ms, easing: EASE_OUT }), [index]);
  const move = useAnimatedStyle(() => {
    const pose = peekPose(from, to, v.value);
    return { opacity: pose.opacity, transform: [{ translateX: pose.x }, { translateY: pose.y }, { rotate: `${pose.lean}deg` }, { scale: pose.scale * (1 + mark.grow * on.value) }] };
  }, [from, to]);
  const tint = useAnimatedStyle(() => ({ opacity: mark.tint * on.value }));
  return (
    <Animated.View
      {...(item && { accessible: true, accessibilityRole: 'button' as const, accessibilityLabel: item.title, accessibilityActions: ACTIVATE, onAccessibilityAction: () => onOpen(item.key) })}
      className={float.className}
      style={[float.style, { position: 'absolute', left: -card.width / 2, top: -card.height / 2, width: card.width, height: card.height }, move]}
    >
      {item ? (
        <>
          <Animated.View className="bg-primary" style={[FILL, CARRY_CARD_CORNERS, tint]} />
          <CarryCardFace item={item} />
        </>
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

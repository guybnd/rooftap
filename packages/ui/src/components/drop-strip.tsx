// The places that come down at the top while something is carried (HOUP-1136,
// HOUP-1196, Guy's pick x4 of Dec 23 2026). CarryHost (carry.tsx) draws it over
// the app, only while something is in hand. The page's source says which tiles
// there are (Documents: Share, Remind me, Just me and Bin), and core's
// drop-strip.ts where they go. Web twin: apps/web components/ui/drop-strip.tsx.
import * as React from 'react';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { DROP_STRIP, springPhysics, type DropPlace, type DropStripSpot } from '@homeup/core';
import { carryStage, type CarryTile } from '../lib/carry-stage';
import { useTilePaint } from '../lib/tile-paint';
import { useThemeMaterial } from '../theme/theme-provider';
import { useStickerStyle } from './sticker';
import { Text } from './text';

const IN = springPhysics(DROP_STRIP.in);
const OUT = springPhysics(DROP_STRIP.out);
const OPEN = springPhysics(DROP_STRIP.open);
const SHUT = springPhysics(DROP_STRIP.shut);
const [topLeft, topRight, bottomRight, bottomLeft] = DROP_STRIP.corners;
const CORNERS = { borderTopLeftRadius: topLeft, borderTopRightRadius: topRight, borderBottomRightRadius: bottomRight, borderBottomLeftRadius: bottomLeft };
const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;

export function DropStrip({ spot }: { spot: DropStripSpot<CarryTile> }) {
  const { top } = spot;
  const y = useSharedValue(DROP_STRIP.from - top);
  React.useEffect(() => {
    y.value = spot.away ? withSpring(DROP_STRIP.outBy - top, OUT) : withSpring(0, IN);
  }, [y, spot.away, top]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View style={[FILL, move]}>
      {spot.places.map((place, i) => (
        <Tile key={place.id} place={place} tile={spot.tiles[i]} />
      ))}
    </Animated.View>
  );
}

function Tile({ place, tile }: { place: DropPlace; tile: CarryTile }) {
  const { id, x, y, w, h } = place;
  const { label, colour, Icon } = tile;
  const [{ over }] = React.useState(carryStage);
  const { pop, kit } = useThemeMaterial();
  const paint = useTilePaint(colour);
  const sticker = useStickerStyle({ fill: paint.fill, dropColor: paint.drop, drop: kit.sticker === 'plain' ? 'none' : 'm', line: pop ? undefined : 0, shape: CORNERS });
  const open = useSharedValue(0);
  useAnimatedReaction(
    () => over.value === id,
    (on, was) => {
      if (on !== (was ?? false)) open.value = withSpring(on ? 1 : 0, on ? OPEN : SHUT);
    },
    [id]
  );
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: 1 + DROP_STRIP.grow * open.value }] }));
  return (
    <Animated.View style={[sticker, { position: 'absolute', left: x, top: y, width: w, height: h, alignItems: 'center', justifyContent: 'center', gap: DROP_STRIP.inner }, grow]}>
      <Icon size={DROP_STRIP.icon} color={paint.ink} strokeWidth={2.1} />
      <Text numberOfLines={1} className="font-semibold text-foreground" style={[{ fontSize: DROP_STRIP.text, lineHeight: 15 }, paint.text ? { color: paint.text } : null]}>
        {label}
      </Text>
    </Animated.View>
  );
}

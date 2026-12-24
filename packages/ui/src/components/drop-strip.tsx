// The places that come down at the top while files are carried (HOUP-1136,
// Guy's pick x4 of Dec 23 2026): Share, Remind me, Just me and Bin. FolderDragHost
// (folder-drag.tsx) draws it over the app, only while a file is in hand; which
// tiles show, and where, is core's drop-strip.ts. Web twin: apps/web
// components/ui/drop-strip.tsx.
import * as React from 'react';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { DROP_ACTIONS, DROP_STRIP, dropActionOf, springPhysics, type DropAction, type DropPlace, type DropStripSpot } from '@homeup/core';
import { Bell, Lock, Share2, Trash2 } from '../icons';
import { folderStage } from '../lib/folder-stage';
import { useThemeMaterial } from '../theme/theme-provider';
import { useFolderPaint } from './folder-picture';
import type { LeadingTileIcon } from './leading-tile';
import { useStickerStyle } from './sticker';
import { Text } from './text';

const ICONS: Record<DropAction, LeadingTileIcon> = { share: Share2, remind: Bell, justMe: Lock, bin: Trash2 };
const IN = springPhysics(DROP_STRIP.in);
const OUT = springPhysics(DROP_STRIP.out);
const OPEN = springPhysics(DROP_STRIP.open);
const SHUT = springPhysics(DROP_STRIP.shut);
const [topLeft, topRight, bottomRight, bottomLeft] = DROP_STRIP.corners;
const CORNERS = { borderTopLeftRadius: topLeft, borderTopRightRadius: topRight, borderBottomRightRadius: bottomRight, borderBottomLeftRadius: bottomLeft };
const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;

export function DropStrip({ spot }: { spot: DropStripSpot }) {
  const { top } = spot;
  const y = useSharedValue(DROP_STRIP.from - top);
  React.useEffect(() => {
    y.value = spot.away ? withSpring(DROP_STRIP.outBy - top, OUT) : withSpring(0, IN);
  }, [y, spot.away, top]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View style={[FILL, move]}>
      {spot.places.map((place) => (
        <Tile key={place.id} place={place} />
      ))}
    </Animated.View>
  );
}

function Tile({ place }: { place: DropPlace }) {
  const { id, x, y, w, h } = place;
  const action = dropActionOf(id) ?? 'bin';
  const { label, colour } = DROP_ACTIONS[action];
  const Icon = ICONS[action];
  const [{ over }] = React.useState(folderStage);
  const { pop, kit } = useThemeMaterial();
  const paint = useFolderPaint(colour);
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

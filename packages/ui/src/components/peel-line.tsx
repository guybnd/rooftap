// Pop: the command line a peeled row shows (Guy's pick "swipe" A,
// 2026-12-07). His idea: "sliding from certain sides will peel the
// appropriate side to a new command line under it".
//
// So pulling a row lifts its pulled side off a hatched tray, and the
// commands for that side are stamped onto the tray as the pull passes each
// step. One sticker showing means the line is armed: let go and that command
// runs, in one move, the way a swipe always has. Pull on until the second
// lands and the line stays open, for a tap.
//
// This file draws the tray and the stickers. The pull itself, and what a
// release means, are in swipe-actions.tsx.
import * as React from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { POP_PEEL, VAPOR } from '@homeup/core';
import { POP_FACE } from '../theme/sketch';
import { PopHatch } from './pop-hatch';
import { stickerStyle } from '../lib/sticker-style';

export interface PeelCommand {
  /** One word, the way the stickers in the mocks are lettered. */
  label: string;
  /** What it does. The line closes either way. */
  onPress: () => void;
  /** Which sticker colour it wears. */
  tone?: 'go' | 'cool' | 'warm' | 'stop';
}

const DAY: Record<NonNullable<PeelCommand['tone']>, string> = {
  go: '#8EF0B4',
  cool: '#9BD2FF',
  warm: '#FFE566',
  stop: '#FF7FC0',
};
const NIGHT: Record<NonNullable<PeelCommand['tone']>, string> = {
  go: VAPOR.lemon,
  cool: VAPOR.cyan,
  warm: VAPOR.lavender,
  stop: VAPOR.pink,
};
const PARTNER_NIGHT: Record<NonNullable<PeelCommand['tone']>, string> = {
  go: VAPOR.pink,
  cool: VAPOR.pink,
  warm: VAPOR.mint,
  stop: VAPOR.cyan,
};

export interface PeelLineProps {
  /** How far the row has been pulled, signed: positive is a pull to the right. */
  pull: SharedValue<number>;
  /** The commands for this side, in the order they land. */
  commands: PeelCommand[];
  /** True when the pull is to the right, so the line sits on the left. */
  fromLeft: boolean;
  ink: string;
  night: boolean;
  radius: number;
  /** Taps only count once the line is open. */
  open: boolean;
  /** How wide the commands are together, so an open line can rest clear of them all. */
  onWidth?: (width: number) => void;
}

export function PeelLine({ pull, commands, fromLeft, ink, night, radius, open, onWidth }: PeelLineProps) {
  return (
    <View pointerEvents={open ? 'box-none' : 'none'} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: radius, overflow: 'hidden' }}>
      <PopHatch night={night} />
      <View
        onLayout={onWidth ? (e) => onWidth(e.nativeEvent.layout.width) : undefined}
        style={[
          { position: 'absolute', top: 0, bottom: 0, flexDirection: fromLeft ? 'row' : 'row-reverse', alignItems: 'center', paddingHorizontal: 8, gap: 8 },
          fromLeft ? { left: 0 } : { right: 0 },
        ]}
      >
        {commands.map((command, at) => (
          <CommandSticker key={command.label} command={command} at={at} pull={pull} fromLeft={fromLeft} ink={ink} night={night} open={open} />
        ))}
      </View>
    </View>
  );
}

function CommandSticker({
  command,
  at,
  pull,
  fromLeft,
  ink,
  night,
  open,
}: {
  command: PeelCommand;
  at: number;
  pull: SharedValue<number>;
  fromLeft: boolean;
  ink: string;
  night: boolean;
  open: boolean;
}) {
  const tone = command.tone ?? 'go';
  const landed = POP_PEEL.stepPx * (at + 1) - POP_PEEL.leadPx;
  const style = useAnimatedStyle(() => {
    const far = fromLeft ? pull.value : -pull.value;
    // Each sticker slaps down over the step before its own.
    const k = Math.max(0, Math.min(1, (far - landed + POP_PEEL.stepPx) / POP_PEEL.stepPx));
    return {
      opacity: k,
      transform: [{ scale: POP_PEEL.slapFromScale + (1 - POP_PEEL.slapFromScale) * k }, { rotate: `${(1 - k) * (fromLeft ? -6 : 6)}deg` }],
    };
  }, [landed, fromLeft]);
  return (
    <Animated.View style={style}>
      <Pressable
        onPress={open ? command.onPress : undefined}
        accessibilityRole="button"
        accessibilityLabel={command.label}
        style={{
          paddingHorizontal: 12,
          paddingVertical: 7,
          ...stickerStyle({ fill: night ? NIGHT[tone] : DAY[tone], ink, drop: [3, 3], dropColor: night ? PARTNER_NIGHT[tone] : ink, shape: 10 }, night),
        }}
      >
        <Text style={[POP_FACE, { fontSize: 14, color: night ? VAPOR.ink : ink }]}>{command.label}</Text>
      </Pressable>
    </Animated.View>
  );
}

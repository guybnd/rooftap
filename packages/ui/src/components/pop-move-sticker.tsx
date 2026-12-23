// Pop: a move sticker. One word and its mark on a coloured sticker with a
// hard drop, the way the mock letters its moves (30-phone.js `.act` and
// `.cmd`). The held row's moves (pop-lift.tsx) and the peel line's commands
// (peel-line.tsx) are both this sticker, so they wear the same colours by day
// and by night. Each caller moves it its own way: it passes the animated
// styles for the drop and for the face.
import * as React from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from './text';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';
import { ITEM_MOVES, POP_LIFT, POP_MOVE_CORNERS, popColour, popPick, type PopLook } from '@homeup/core';

const corners = ([tl, tr, br, bl]: readonly number[]) => ({
  borderTopLeftRadius: tl,
  borderTopRightRadius: tr,
  borderBottomRightRadius: br,
  borderBottomLeftRadius: bl,
});
import { POP_FACE } from '../theme/sketch';

export type PopMoveKind = keyof typeof POP_LIFT.actFill;

/** The two sizes in the mock: a held row's move (`act`) and a peel line's command (`cmd`). */
const SIZES = {
  act: { height: POP_LIFT.actHeightPx, padLeft: 9, padRight: 11, shape: corners(POP_MOVE_CORNERS.act) },
  cmd: { height: 40, padLeft: 8, padRight: 10, shape: corners(POP_MOVE_CORNERS.cmd) },
  /** A sheet's moves under its title (HOUP-926 S3 mock `.mv .act`): a round pill, 38px high, 13px words. */
  sheet: { height: ITEM_MOVES.heightPx, padLeft: ITEM_MOVES.padPx, padRight: ITEM_MOVES.padPx, shape: { borderRadius: 999 } },
} as const;
const FONT_PX: Partial<Record<keyof typeof SIZES, number>> = { sheet: ITEM_MOVES.fontPx };
const MARK_GAP: Partial<Record<keyof typeof SIZES, number>> = { sheet: ITEM_MOVES.markGapPx };

export interface PopMoveStickerProps {
  kind: PopMoveKind;
  label: string;
  icon?: (colour: string) => React.ReactNode;
  ink: string;
  look: PopLook;
  size: keyof typeof SIZES;
  onPress?: () => void;
  /** Where the drop sits under the face: the caller springs it. */
  dropStyle?: StyleProp<AnimatedStyle<ViewStyle>>;
  /** The face's own move, such as a press onto its drop. */
  faceStyle?: StyleProp<AnimatedStyle<ViewStyle>>;
}

export function PopMoveSticker({ kind, label, icon, ink, look, size, onPress, dropStyle, faceStyle }: PopMoveStickerProps) {
  const fill = POP_LIFT.actFill[kind];
  const s = SIZES[size];
  // A sheet's moves keep dark words and an ink drop by night too (S3 mock: dark `color`, small ink `box-shadow`).
  const flat = size === 'sheet';
  const colour = flat ? look.black : look.dark ? look.ink : ink;
  return (
    <View>
      <Animated.View pointerEvents="none" style={[FILL, s.shape, { backgroundColor: look.dark && !flat ? popColour(look, fill.nightDrop) : ink }, dropStyle]} />
      <Animated.View style={faceStyle}>
        <Pressable
          onPress={onPress}
          disabled={!onPress}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={[
            s.shape,
            {
              height: s.height,
              paddingLeft: s.padLeft,
              paddingRight: s.padRight,
              flexDirection: 'row',
              alignItems: 'center',
              gap: MARK_GAP[size] ?? 5,
              backgroundColor: popPick(look, fill),
              borderColor: ink,
              borderWidth: 2.5,
            },
          ]}
        >
          {icon?.(colour)}
          <Text style={[POP_FACE, { fontSize: FONT_PX[size] ?? 12, color: colour }]}>{label}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;

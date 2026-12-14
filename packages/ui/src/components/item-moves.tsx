// The moves under an item sheet's title (Guy's pick S3, HOUP-926): Done,
// Tomorrow, Later and Comment as move stickers, so the things you came to do
// sit above the details. Under Pop they are the held row's stickers in the
// sheet size (pop-move-sticker.tsx); other looks get a plain outlined pill.
// Web twin: apps/web/src/components/ui/item-moves.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { ITEM_MOVES, POP_INK, VAPOR } from '@homeup/core';
import { Text } from './text';
import { PopMoveSticker, type PopMoveKind } from './pop-move-sticker';
import { useThemeMaterial } from '../theme/theme-provider';
import * as haptics from '../lib/haptics';

export interface ItemMove {
  id: string;
  label: string;
  Icon: LucideIcon;
  /** The sticker colour, from the held row's moves (POP_LIFT.actFill). */
  kind: PopMoveKind;
  onPress: () => void;
}

/** A row of moves for a sheet's band (ItemSheet `bandExtra`). */
export function ItemMoves({ moves }: { moves: ItemMove[] }) {
  const material = useThemeMaterial();
  const night = material.scheme === 'dark';
  const ink = night ? VAPOR.lavender : POP_INK;
  if (moves.length === 0) return null;
  return (
    <View
      className="flex-row flex-wrap px-4"
      style={{ gap: ITEM_MOVES.gapPx, paddingBottom: ITEM_MOVES.bottomPx }}
      accessibilityRole="toolbar"
    >
      {moves.map((m) => {
        const press = () => {
          haptics.select();
          m.onPress();
        };
        if (material.pop) {
          return (
            <PopMoveSticker
              key={m.id}
              kind={m.kind}
              label={m.label}
              icon={(colour) => <m.Icon size={ITEM_MOVES.iconPx} color={colour} strokeWidth={2.4} />}
              ink={ink}
              night={night}
              size="sheet"
              onPress={press}
              dropStyle={{ transform: [{ translateX: ITEM_MOVES.dropPx[0] }, { translateY: ITEM_MOVES.dropPx[1] }] }}
            />
          );
        }
        return (
          <Pressable
            key={m.id}
            onPress={press}
            accessibilityRole="button"
            accessibilityLabel={m.label}
            className="flex-row items-center rounded-full border border-border bg-card active:bg-accent/30"
            style={{ height: ITEM_MOVES.heightPx, paddingHorizontal: ITEM_MOVES.padPx, gap: ITEM_MOVES.markGapPx }}
          >
            <m.Icon size={ITEM_MOVES.iconPx} className="text-foreground" strokeWidth={2.2} />
            <Text className="font-semibold text-foreground" style={{ fontSize: ITEM_MOVES.fontPx }}>
              {m.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

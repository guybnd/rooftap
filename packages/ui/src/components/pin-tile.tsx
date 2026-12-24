// A pinned file (HOUP-1138, Guy's extra 6 of Dec 23 2026): its type's picture
// over its name, in its type's colour, three across at the top of Documents.
// The numbers are the pick page's. Web twin:
// apps/web/src/components/ui/pin-tile.tsx.
import * as React from 'react';
import type { ViewStyle } from 'react-native';
import { hueSwatch, popTile, type SectionHue } from '@homeup/core';
import { memoRow } from '../lib/memo-row';
import { PopPressable } from '../primitives/pop-press';
import { useThemeMaterial } from '../theme/theme-provider';
import type { LeadingTileIcon } from './leading-tile';
import { useStickerStyle } from './sticker';
import { Text } from './text';

/** Between two pinned files. */
export const PIN_GAP = 9;

const CORNERS = { borderTopLeftRadius: 15, borderTopRightRadius: 18, borderBottomRightRadius: 14, borderBottomLeftRadius: 17 } as const;
const BOX: ViewStyle = { flex: 1, minWidth: 0, gap: 5, paddingVertical: 9, paddingHorizontal: 10 };
const MENU_ACTION = [{ name: 'longpress', label: 'File actions' }];

export interface PinTileProps {
  name: string;
  hue: SectionHue;
  Icon: LeadingTileIcon;
  onPress: () => void;
  /** The file's menu, for a screen reader. A finger's hold is the list's (FolderDragArea), which times it on the UI thread. */
  onLongPress: () => void;
}

function PinTileView({ name, hue, Icon, onPress, onLongPress }: PinTileProps) {
  const { pop, look, scheme, kit } = useThemeMaterial();
  const paint = React.useMemo(() => {
    if (pop) {
      const tile = popTile(hue, look);
      return { fill: tile.cardFill, drop: tile.cardShadow, ink: look.ink };
    }
    const swatch = hueSwatch(hue, scheme);
    return { fill: swatch.tile, drop: undefined, ink: swatch.glyph };
  }, [pop, look, scheme, hue]);
  const sticker = useStickerStyle({ fill: paint.fill, dropColor: paint.drop, drop: kit.sticker === 'plain' ? 'none' : 'm', line: pop ? undefined : 0, shape: CORNERS });
  return (
    <PopPressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}, pinned`}
      accessibilityHint="Opens the file. Hold for file actions."
      accessibilityActions={MENU_ACTION}
      onAccessibilityAction={onLongPress}
      className={pop ? undefined : 'active:opacity-80'}
      style={[sticker, BOX]}
    >
      <Icon size={19} color={paint.ink} strokeWidth={2.1} />
      <Text numberOfLines={1} className="font-semibold text-foreground" style={[{ fontSize: 13.5, lineHeight: 18 }, pop ? { color: look.ink } : null]}>
        {name}
      </Text>
    </PopPressable>
  );
}

/** Draws again only when what it shows changes. */
export const PinTile = memoRow(PinTileView);

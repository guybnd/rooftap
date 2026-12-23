// A Documents folder as a card (HOUP-1128, Guy's pick C of Dec 23 2026): the
// folder's own colour, its picture, its name and one line of what it holds,
// two to a row. Pop draws it as a sticker that sinks when pressed; the other
// themes as a tinted card. The numbers are the pick page's. Web twin:
// apps/web/src/components/ui/folder-card.tsx.
import * as React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { FolderFace } from '@homeup/core';
import { memoRow } from '../lib/memo-row';
import { useThemeMaterial } from '../theme/theme-provider';
import { FolderPicture, useFolderPaint } from './folder-picture';
import { HoldGesture } from './hold-gesture';
import { useStickerStyle } from './sticker';
import { PopPressable } from '../primitives/pop-press';
import { Text } from './text';

/** Between two cards, both ways. */
export const FOLDER_CARD_GAP = 11;

const CORNERS = { borderTopLeftRadius: 16, borderTopRightRadius: 19, borderBottomRightRadius: 15, borderBottomLeftRadius: 18 } as const;
const BOX: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, minHeight: 57 };

/** React Native's own time for a long press. */
const HOLD_MS = 500;
const MENU_ACTION = [{ name: 'longpress', label: 'Folder actions' }];

export interface FolderCardProps extends FolderFace {
  name: string;
  /** What it holds: "4 files", or what expires next. */
  line: string;
  /** Something is in it, so its picture shows paper. */
  filled: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  /** Instead of "<name>, folder, <line>". */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

function FolderCardView({ icon, colour, name, line, filled, onPress, onLongPress, accessibilityLabel, accessibilityHint, style }: FolderCardProps) {
  const { pop, kit } = useThemeMaterial();
  const paint = useFolderPaint(colour);
  // Pop's card is outlined and drops its folder's deep shade; elsewhere the kit decides, with no outline.
  const sticker = useStickerStyle({ fill: paint.fill, dropColor: paint.drop, drop: kit.sticker === 'plain' ? 'none' : 'l', line: pop ? undefined : 0, shape: CORNERS });
  const letters = paint.text ? { color: paint.text } : null;
  const card = (
    <PopPressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${name}, folder, ${line}`}
      // The menu behind a hold, for a screen reader too.
      accessibilityActions={onLongPress ? MENU_ACTION : undefined}
      onAccessibilityAction={onLongPress}
      accessibilityHint={accessibilityHint}
      className={pop ? undefined : 'active:opacity-80'}
      style={[sticker, BOX, style]}
    >
      <FolderPicture icon={icon} colour={colour} size={38} filled={filled} />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="font-semibold text-foreground" style={[{ fontSize: 14.5, lineHeight: 18 }, letters]}>
          {name}
        </Text>
        <Text numberOfLines={1} className="text-foreground" style={[{ fontSize: 12.5, lineHeight: 17, opacity: 0.8, fontVariant: ['tabular-nums'] }, letters]}>
          {line}
        </Text>
      </View>
    </PopPressable>
  );
  // The UI thread times the hold. With a JS timer, a hold while the app was busy opened the folder in place of its menu.
  return onLongPress ? (
    <HoldGesture minDuration={HOLD_MS} onHold={onLongPress}>
      {card}
    </HoldGesture>
  ) : (
    card
  );
}

/** Draws again only when what it shows changes (memoRow), not on every render of the screen around it. */
export const FolderCard = memoRow(FolderCardView);

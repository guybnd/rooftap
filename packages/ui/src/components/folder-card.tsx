// A Documents folder as a card (HOUP-1128, Guy's pick C of Dec 23 2026): the
// folder's own colour, its picture, its name and one line of what it holds,
// two to a row. Pop draws it as a sticker that sinks when pressed; the other
// themes as a tinted card. The numbers are the pick page's. Web twin:
// apps/web/src/components/ui/folder-card.tsx.
import * as React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { FOLDER_PICTURE, folderCardLine, folderCardLineParts, type DragBox, type FolderFace } from '@homeup/core';
import { memoRow } from '../lib/memo-row';
import { useThemeMaterial } from '../theme/theme-provider';
import { FolderBell } from './folder-bell';
import { FolderCardPicture } from './folder-motion';
import { TargetLine } from './opening-picture';
import { useTilePaint } from '../lib/tile-paint';
import { useStickerStyle } from './sticker';
import { PopPressable } from '../primitives/pop-press';
import { Text } from './text';

/** Between two cards, both ways. */
export const FOLDER_CARD_GAP = 11;

const CORNERS = { borderTopLeftRadius: 16, borderTopRightRadius: 19, borderBottomRightRadius: 15, borderBottomLeftRadius: 18 } as const;
const PICTURE = 38;
const PAD = 10;
const LINE = 2.5;
const BOX: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 10, padding: PAD, minHeight: 57 };

/** Where the picture sits in a card's box, for a file on its way there. */
export function folderCardPictureBox(card: DragBox, pop: boolean): DragBox {
  const h = Math.round((PICTURE * FOLDER_PICTURE.height) / FOLDER_PICTURE.width);
  return { x: card.x + PAD + (pop ? LINE : 0), y: card.y + (card.h - h) / 2, w: PICTURE, h };
}

const SMALL = { fontSize: 12.5, lineHeight: 17, opacity: 0.8, fontVariant: ['tabular-nums' as const] };

const MENU_ACTION = [{ name: 'longpress', label: 'Folder actions' }];

export interface FolderCardProps extends FolderFace {
  /** The folder's id: a file can be dropped on it and flies into it. */
  id: string;
  name: string;
  /** What it holds: "4 documents", or the file that `expires` next. */
  line: string;
  /** The day that file expires (HOUP-1137). */
  expires?: string;
  /** Something is in it, so its picture shows paper. */
  filled: boolean;
  onPress: () => void;
  /** The folder's menu, for a screen reader. A finger's hold is the list's (CarryArea), which times it on the UI thread. */
  onLongPress?: () => void;
  /** Instead of "<name>, folder, <line>". */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

function FolderCardView({ id, icon, colour, name, line, expires, filled, onPress, onLongPress, accessibilityLabel, accessibilityHint, style }: FolderCardProps) {
  const { pop, kit } = useThemeMaterial();
  const paint = useTilePaint(colour);
  // Pop's card is outlined and drops its folder's deep shade; elsewhere the kit decides, with no outline.
  const sticker = useStickerStyle({ fill: paint.fill, dropColor: paint.drop, drop: kit.sticker === 'plain' ? 'none' : 'l', line: pop ? undefined : 0, shape: CORNERS });
  const small = [SMALL, paint.text ? { color: paint.text } : null];
  const letters = paint.text ? { color: paint.text } : null;
  return (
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
      <View>
        <FolderCardPicture id={id} icon={icon} colour={colour} size={PICTURE} filled={filled} />
        {expires ? <FolderBell id={id} expires={expires} /> : null}
      </View>
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="font-semibold text-foreground" style={[{ fontSize: 14.5, lineHeight: 18 }, letters]}>
          {name}
        </Text>
        <TargetLine place={`p:${id}`} line={folderCardLine({ line, expires })}>
          {(shown) => {
            const { words, day } = folderCardLineParts(shown);
            const text = (
              <Text numberOfLines={1} className={day ? 'shrink text-foreground' : 'text-foreground'} style={small}>
                {words}
              </Text>
            );
            // A long file name is cut short, its day never is.
            return day ? (
              <View className="flex-row">
                {text}
                <Text className="text-foreground" style={small}>
                  {day}
                </Text>
              </View>
            ) : (
              text
            );
          }}
        </TargetLine>
      </View>
    </PopPressable>
  );
}

/** Draws again only when what it shows changes (memoRow), not on every render of the screen around it. */
export const FolderCard = memoRow(FolderCardView);

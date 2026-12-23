// The New folder and Edit folder sheet (HOUP-1127, Guy's pick A of Dec 23
// 2026): the folder drawn large, its name, an Automatic chip, 21 pictures and
// ten colours. The picture follows the name until someone taps one. What each
// tap does is core's useFolderLookSheet. Web twin:
// apps/web/src/components/documents/folder-look-sheet.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import {
  FOLDER_COLOURS,
  FOLDER_ICONS,
  FOLDER_ICON_LABELS,
  FOLDER_TONES,
  popSpring,
  springPhysics,
  useFolderLookSheet,
  type FolderColour,
  type FolderFace,
  type FolderIcon,
  type FolderLookSheetProps,
} from '@homeup/core';
import { Check, Sparkles } from '../icons';
import * as haptics from '../lib/haptics';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { BottomSheet, withSheetPresence } from './bottom-sheet';
import { Button } from './button';
import { PopOffBlock } from '../theme/pop-ink';
import { FolderGlyph, FolderPicture, useFolderPaint } from './folder-picture';
import { Input } from './input';
import { useStickerStyle } from './sticker';
import { Text } from './text';

const POP_IN = springPhysics(popSpring(0.8, 0.45));
const COLUMNS = 7;
const GAP = 7;

/** The folder as it will look, with a small jump each time its face changes. */
function BigFolder({ icon, colour }: FolderFace) {
  const still = useStillMotion();
  const scale = useSharedValue(1);
  const first = React.useRef(true);
  React.useEffect(() => {
    if (first.current || still) {
      first.current = false;
      return;
    }
    scale.value = 0.72;
    scale.value = withSpring(1, POP_IN);
  }, [icon, colour, still, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={style}>
      <FolderPicture icon={icon} colour={colour} size={112} />
    </Animated.View>
  );
}

const ICON_CORNERS = { borderTopLeftRadius: 13, borderTopRightRadius: 15, borderBottomRightRadius: 12, borderBottomLeftRadius: 16 } as const;

const IconButton = React.memo(function IconButton({ icon, picked: colour, onPick }: { icon: FolderIcon; /** The folder's colour when this is its picture. */ picked: FolderColour | null; onPick: (icon: FolderIcon) => void }) {
  const { look, pop } = useThemeMaterial();
  const on = colour !== null;
  const paint = useFolderPaint(colour ?? FOLDER_COLOURS[0]);
  const sticker = useStickerStyle({ fill: paint.fill, drop: pop ? 's' : 'none', line: pop ? undefined : 0, shape: ICON_CORNERS });
  return (
    <Pressable
      onPress={() => onPick(icon)}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={FOLDER_ICON_LABELS[icon]}
      className={on ? 'items-center justify-center' : 'items-center justify-center bg-muted'}
      // Seven across: the gaps come out of the row, the rest is shared.
      style={[{ width: `${100 / COLUMNS}%`, aspectRatio: 1, flexShrink: 1, flexGrow: 1, flexBasis: 0 }, ICON_CORNERS, on ? sticker : null]}
    >
      <FolderGlyph icon={icon} size={20} color={on ? paint.ink : look.text} />
    </Pressable>
  );
});

const COLOUR_CORNERS = { borderTopLeftRadius: 10, borderTopRightRadius: 13, borderBottomRightRadius: 9, borderBottomLeftRadius: 14 } as const;

const ColourButton = React.memo(function ColourButton({ colour, on, onPick }: { colour: FolderColour; on: boolean; onPick: (colour: FolderColour) => void }) {
  const { pop } = useThemeMaterial();
  const paint = useFolderPaint(colour);
  // The soft looks fill a folder with a tint too faint to tell ten apart by,
  // so their swatches wear the strong shade.
  const [fill, tick] = pop ? [paint.fill, paint.ink] : [paint.ink, paint.fill];
  const sticker = useStickerStyle({ fill, drop: 'none', line: pop ? undefined : 0, shape: COLOUR_CORNERS });
  return (
    <Pressable
      onPress={() => onPick(colour)}
      // 30 px to the eye, 44 to the finger.
      hitSlop={{ top: 7, bottom: 7, left: 2, right: 2 }}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={FOLDER_TONES[colour].label}
      style={[sticker, { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }]}
    >
      {on ? <Check size={15} color={tick} strokeWidth={2.6} /> : null}
    </Pressable>
  );
});

function AutomaticChip({ on, onPress }: { on: boolean; onPress: () => void }) {
  const { look, pop } = useThemeMaterial();
  const fill = look.dark ? look.blocks[look.fixed.accent] : look.today;
  const sticker = useStickerStyle({ fill, drop: pop ? 's' : 'none', line: pop ? 2 : 0, shape: 16 });
  const lit = on && pop;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={7}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      className={lit ? 'flex-row items-center self-start' : on ? 'flex-row items-center self-start bg-primary/15' : 'flex-row items-center self-start bg-muted'}
      style={[{ height: 30, paddingHorizontal: 12, gap: 6, borderRadius: 16 }, lit ? sticker : null]}
    >
      <PopOffBlock>
        <Sparkles size={14} color={lit ? look.ink : undefined} className={lit ? undefined : on ? 'text-primary' : 'text-foreground'} />
        <Text className={on && !lit ? 'font-semibold text-primary' : 'font-semibold text-foreground'} style={[{ fontSize: 13 }, lit ? { color: look.ink } : null]}>
          Automatic
        </Text>
      </PopOffBlock>
    </Pressable>
  );
}

const ICON_ROWS: (readonly FolderIcon[])[] = Array.from({ length: Math.ceil(FOLDER_ICONS.length / COLUMNS) }, (_, i) => FOLDER_ICONS.slice(i * COLUMNS, (i + 1) * COLUMNS));

function FolderLookSheetView(props: FolderLookSheetProps) {
  const { open, onOpenChange, folder, looks } = props;
  const sheet = useFolderLookSheet(props);
  const { change } = sheet;
  const pickIcon = React.useCallback(
    (icon: FolderIcon) => {
      haptics.select();
      change({ type: 'icon', icon });
    },
    [change]
  );
  const pickColour = React.useCallback((colour: FolderColour) => {
    haptics.select();
    change({ type: 'colour', colour });
  }, [change]);

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <View className="px-4 pb-6">
        <View className="flex-row items-center" style={{ gap: 18, marginBottom: 12 }}>
          {looks ? <BigFolder {...sheet.face} /> : null}
          <View className="min-w-0 flex-1 gap-2">
            <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
              {sheet.title}
            </Text>
            <Input
              value={sheet.draft.name}
              onChangeText={(name) => change({ type: 'name', name })}
              placeholder="Name"
              accessibilityLabel="Folder name"
              // Someone changing a picture did not come to type.
              autoFocus={!folder || !looks}
              returnKeyType="done"
              onSubmitEditing={sheet.save}
            />
          </View>
        </View>

        {looks ? (
          <>
            <AutomaticChip on={sheet.automatic} onPress={() => change({ type: 'automatic' })} />
            <View accessibilityRole="radiogroup" accessibilityLabel="Picture" style={{ gap: GAP, marginVertical: 10 }}>
              {ICON_ROWS.map((row) => (
                <View key={row[0]} className="flex-row" style={{ gap: GAP }}>
                  {row.map((icon) => (
                    // Only the picked one wears the colour, so a new colour draws one button again, not 21.
                    <IconButton key={icon} icon={icon} picked={sheet.face.icon === icon ? sheet.face.colour : null} onPick={pickIcon} />
                  ))}
                </View>
              ))}
            </View>
            <View accessibilityRole="radiogroup" accessibilityLabel="Colour" className="flex-row justify-between">
              {FOLDER_COLOURS.map((colour) => (
                <ColourButton key={colour} colour={colour} on={sheet.face.colour === colour} onPick={pickColour} />
              ))}
            </View>
          </>
        ) : null}

        <View className="flex-row" style={{ gap: 10, marginTop: 12 }}>
          <Button variant="outline" className="h-[42px] flex-1" onPress={() => onOpenChange(false)}>
            <Text>Cancel</Text>
          </Button>
          <Button className="h-[42px] flex-1" onPress={sheet.save} disabled={!sheet.canSave}>
            <Text>{sheet.submitLabel}</Text>
          </Button>
        </View>
      </View>
    </BottomSheet>
  );
}

/** Mounts only while open, so a closed sheet costs its screen nothing and each opening starts from its folder. */
export const FolderLookSheet = withSheetPresence(FolderLookSheetView);

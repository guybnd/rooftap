// How a person picks the look of a thing of theirs (HOUP-1127, HOUP-1196, Guy's
// pick icon A of Dec 23 2026): a grid of pictures, seven across, a row of the
// ten tile colours, and the thing drawn large with a small jump at each change.
// The page passes in its set of pictures and draws one (Documents: folder
// pictures). Web twin: apps/web components/ui/look-picker.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { LOOK_PICKER, TILE_COLOURS, TILE_TONES, springPhysics, type TileColour } from '@homeup/core';
import { Check } from '../icons';
import * as haptics from '../lib/haptics';
import { useTilePaint } from '../lib/tile-paint';
import { PopOffBlock } from '../theme/pop-ink';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { useStickerStyle } from './sticker';

const JUMP = springPhysics(LOOK_PICKER.jump);
const { across: COLUMNS, gap: GAP } = LOOK_PICKER;

/** The thing as it will look. It jumps each time `of` changes. */
export function JumpsOnChange({ of, children }: { of: string; children: React.ReactNode }) {
  const still = useStillMotion();
  const scale = useSharedValue(1);
  const first = React.useRef(true);
  React.useEffect(() => {
    if (first.current || still) {
      first.current = false;
      return;
    }
    scale.value = LOOK_PICKER.jumpFrom;
    scale.value = withSpring(1, JUMP);
  }, [of, still, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

const ICON_CORNERS = { borderTopLeftRadius: 13, borderTopRightRadius: 15, borderBottomRightRadius: 12, borderBottomLeftRadius: 16 } as const;

/** Draws one picture of the set, 20 px, in this ink. The same function each time, so a pick draws two buttons and not all. */
type DrawIcon<T extends string> = (icon: T, color: string) => React.ReactNode;

interface IconButtonProps<T extends string> {
  icon: T;
  label: string;
  draw: DrawIcon<T>;
  /** The thing's colour when this is its picture. */
  picked: TileColour | null;
  onPick: (icon: T) => void;
}

const IconButton = React.memo(function IconButton({ icon, label, draw, picked: colour, onPick }: IconButtonProps<string>) {
  const { look, pop } = useThemeMaterial();
  const on = colour !== null;
  const paint = useTilePaint(colour ?? TILE_COLOURS[0]);
  const sticker = useStickerStyle({ fill: paint.fill, drop: pop ? 's' : 'none', line: pop ? undefined : 0, shape: ICON_CORNERS });
  return (
    <Pressable
      onPress={() => {
        haptics.select();
        onPick(icon);
      }}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      className={on ? 'items-center justify-center' : 'items-center justify-center bg-muted'}
      // The gaps come out of the row, the rest is shared.
      style={[{ width: `${100 / COLUMNS}%`, aspectRatio: 1, flexShrink: 1, flexGrow: 1, flexBasis: 0 }, ICON_CORNERS, on ? sticker : null]}
    >
      <PopOffBlock>{draw(icon, on ? paint.ink : look.text)}</PopOffBlock>
    </Pressable>
  );
}) as unknown as <T extends string>(props: IconButtonProps<T>) => React.ReactNode;

export interface IconPickerProps<T extends string> {
  icons: readonly { id: T; label: string }[];
  draw: DrawIcon<T>;
  picked: T;
  colour: TileColour;
  onPick: (icon: T) => void;
}

export function IconPicker<T extends string>({ icons, draw, picked, colour, onPick }: IconPickerProps<T>) {
  const rows = Array.from({ length: Math.ceil(icons.length / COLUMNS) }, (_, i) => icons.slice(i * COLUMNS, (i + 1) * COLUMNS));
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Picture" style={{ gap: GAP, marginVertical: 10 }}>
      {rows.map((row) => (
        <View key={row[0].id} className="flex-row" style={{ gap: GAP }}>
          {row.map(({ id, label }) => (
            // Only the picked one wears the colour, so a new colour draws one button again, not the set.
            <IconButton key={id} icon={id} label={label} draw={draw} picked={picked === id ? colour : null} onPick={onPick} />
          ))}
          {/* A last row that is not full keeps its buttons the size of the others. */}
          {Array.from({ length: COLUMNS - row.length }, (_, i) => (
            <View key={i} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}

const COLOUR_CORNERS = { borderTopLeftRadius: 10, borderTopRightRadius: 13, borderBottomRightRadius: 9, borderBottomLeftRadius: 14 } as const;

const ColourButton = React.memo(function ColourButton({ colour, on, onPick }: { colour: TileColour; on: boolean; onPick: (colour: TileColour) => void }) {
  const { pop } = useThemeMaterial();
  const paint = useTilePaint(colour);
  // The soft looks fill a tile with a tint too faint to tell ten apart by, so
  // their swatches wear the strong shade.
  const [fill, tick] = pop ? [paint.fill, paint.ink] : [paint.ink, paint.fill];
  const sticker = useStickerStyle({ fill, drop: 'none', line: pop ? undefined : 0, shape: COLOUR_CORNERS });
  return (
    <Pressable
      onPress={() => {
        haptics.select();
        onPick(colour);
      }}
      // 30 px to the eye, 44 to the finger.
      hitSlop={{ top: 7, bottom: 7, left: 2, right: 2 }}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={TILE_TONES[colour].label}
      style={[sticker, { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }]}
    >
      {on ? <Check size={15} color={tick} strokeWidth={2.6} /> : null}
    </Pressable>
  );
});

export function ColourPicker({ picked, onPick }: { picked: TileColour; onPick: (colour: TileColour) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Colour" className="flex-row justify-between">
      {TILE_COLOURS.map((colour) => (
        <ColourButton key={colour} colour={colour} on={picked === colour} onPick={onPick} />
      ))}
    </View>
  );
}

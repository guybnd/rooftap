// The dock of folders that rises from the bottom while a file is carried and
// the page's own folders are off the screen (HOUP-1129). FolderDragHost
// (folder-drag.tsx) draws it over the app; the sums are core's folder-drag.ts.
import * as React from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { FOLDER_DOCK, dockFit, dockNameShows, dockPlaces, springPhysics, useStableState, type DockFolder, type FileFace, type FolderDock } from '@homeup/core';
import { folderStage, folderStore, type CarriedFile } from '../lib/folder-stage';
import { PopOffBlock } from '../theme/pop-ink';
import { usePopPage } from '../theme/sketch';
import { useThemeMaterial } from '../theme/theme-provider';
import { FolderMotionPicture } from './folder-motion';
import { FolderPicture } from './folder-picture';
import { LeadingTile } from './leading-tile';
import { useStickerStyle } from './sticker';
import { Text } from './text';

export const DOCK_IN = springPhysics(FOLDER_DOCK.in);
export const DOCK_OUT = springPhysics(FOLDER_DOCK.out);
const DOCK_SWAP = springPhysics(FOLDER_DOCK.swap);
const DOCK_CORNERS = { borderTopLeftRadius: 24, borderTopRightRadius: 26, borderBottomRightRadius: 23, borderBottomLeftRadius: 27 };
const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;

/** The corners of a file's card in the hand and in a peek. */
export const FOLDER_CARD_CORNERS = { borderTopLeftRadius: 17, borderTopRightRadius: 19, borderBottomRightRadius: 16, borderBottomLeftRadius: 20 };

/** A sticker that floats over the page, in the theme on screen. */
export function useFloatStyle(shape: ViewStyle): { style: ViewStyle; className: string | undefined } {
  const { pop, look } = useThemeMaterial();
  const style = useStickerStyle({ fill: pop ? look.panel : undefined, tone: 'glow', drop: 'xl', line: pop ? undefined : 0, shape });
  return { style, className: pop ? undefined : 'border border-border bg-card' };
}

/** What a file's or folder's card shows: its tile or picture, then its name. */
export function FileCardFace({ item }: { item: CarriedFile | FileFace }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10 }}>
      <PopOffBlock>
        {item.folder ? <FolderPicture {...item.folder} size={36} /> : <LeadingTile hue={item.hue} Icon={item.Icon} size="md" />}
        <Text numberOfLines={1} className="min-w-0 flex-1 font-semibold text-foreground" style={{ fontSize: 14 }}>
          {item.title}
        </Text>
      </PopOffBlock>
    </View>
  );
}

/** The dock for what is in hand, or none. */
export function FolderDocks({ dock, width, bottom }: { dock: FolderDock | null; width: number; bottom: number }) {
  // A new set of folders slides in while the old one slides out.
  const [docks, setDocks] = useStableState<{ dock: FolderDock; out: 'swap' | 'away' | null }[]>(dock ? [{ dock, out: null }] : []);
  React.useEffect(() => {
    setDocks((was) => {
      const kept = was.map((d) => (d.dock.key === dock?.key ? d : { ...d, out: d.out ?? (dock ? ('swap' as const) : ('away' as const)) }));
      return dock && !was.some((d) => d.dock.key === dock.key) ? [...kept, { dock, out: null }] : kept;
    });
  }, [dock, setDocks]);
  return (
    <PopOffBlock>
      {docks.map((d) => (
        <Dock key={d.dock.key} dock={d.dock} out={d.out} width={width} bottom={bottom} />
      ))}
    </PopOffBlock>
  );
}

function Dock({ dock, out, width, bottom }: { dock: FolderDock; out: 'swap' | 'away' | null; width: number; bottom: number }) {
  const [{ rolled, dockAway }] = React.useState(folderStage);
  const float = useFloatStyle(DOCK_CORNERS);
  const { inset, height, hideBy, item, pad } = FOLDER_DOCK;
  const by = hideBy + bottom;
  const y = useSharedValue(by);
  React.useEffect(() => {
    // `putDockAway` has already sent it off.
    if (out === 'away') return;
    // A finger that let go as this dock was being drawn has sent it off too: that holds.
    if (!out && folderStore.session()?.dock?.key === dock.key) dockAway.value = 0;
    y.value = out ? withSpring(by, DOCK_SWAP) : withSpring(0, DOCK_IN);
  }, [y, out, by, dockAway, dock.key]);
  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: y.value + dockAway.value * by }] }), [by]);
  const { many, gap } = dockFit(dock.folders.length, width, dock.inner);
  const names = useSharedValue<number[]>([]);
  const roll = useAnimatedStyle(() => ({ transform: [{ translateX: out ? 0 : -rolled.value }] }), [out]);
  const places = React.useMemo(
    () => dockPlaces(dock.folders.map((f) => f.id), { width, height: 0 }, { rolled: 0, inner: dock.inner, lift: 0 }),
    [dock, width]
  );
  // Icons grow out over the dock's top, but never past its sides.
  const over = 70;
  return (
    <Animated.View style={[{ position: 'absolute', left: inset.left, right: inset.right, bottom: inset.bottom + bottom, height }, rise]}>
      <View className={float.className} style={[float.style, FILL]} />
      <View style={{ position: 'absolute', left: 2, right: 2, top: -over, bottom: -4, overflow: many ? 'hidden' : 'visible' }}>
        <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: pad.under + 4, height: item.height }, roll]}>
          {dock.folders.map((folder, i) => (
            <DockIcon key={folder.id} folder={folder} index={i} x={places[i].x - inset.left - 2} best={folder.id === dock.bestId} still={out !== null} names={names} step={item.width + gap} />
          ))}
        </Animated.View>
      </View>
    </Animated.View>
  );
}

interface DockIconProps {
  folder: DockFolder;
  index: number;
  x: number;
  best: boolean;
  still: boolean;
  /** How wide each name in the dock is: each icon puts its own in. */
  names: SharedValue<number[]>;
  /** From one icon to the next. */
  step: number;
}

function DockIcon({ folder, index, x, best, still, names, step }: DockIconProps) {
  const [{ grown }] = React.useState(folderStage);
  const { pop, look } = useThemeMaterial();
  const { tints } = usePopPage();
  const { item, grow } = FOLDER_DOCK;
  const style = useAnimatedStyle(() => {
    const m = still ? 0 : (grown.value[index] ?? 0);
    return { zIndex: Math.round(m * 10), transform: [{ translateY: -grow.lift * m }, { scale: 1 + grow.scale * m }] };
  }, [index, still]);
  // While its dock slides out, the thumb's place is another dock's.
  const name = useAnimatedStyle(
    () => ({ opacity: withTiming(still || dockNameShows(index, grown.value, names.value, step) ? 1 : 0, { duration: 120 }) }),
    [index, still, step]
  );
  return (
    <Animated.View style={[{ position: 'absolute', left: x, top: 0, width: item.width, height: item.height, alignItems: 'center', transformOrigin: ['50%', item.height, 0] }, style]}>
      <FolderMotionPicture icon={folder.icon} colour={folder.colour} place={`d:${folder.id}`} size={item.folder} filled={folder.filled} />
      <Animated.View
        onLayout={(e) => {
          const { width } = e.nativeEvent.layout;
          names.modify((all) => {
            'worklet';
            all[index] = width;
            return all;
          });
        }}
        className={best && !pop ? 'bg-primary' : undefined}
        style={[{ marginTop: 4, maxWidth: item.width + 4, borderRadius: 7 }, best ? { paddingHorizontal: 5 } : null, best && pop ? { backgroundColor: tints.main } : null, name]}
      >
        {/* The dock is one fixed size, and its names keep apart by it. */}
        <Text numberOfLines={1} maxFontSizeMultiplier={1} className={best && !pop ? 'font-semibold text-primary-foreground' : 'font-semibold text-foreground'} style={[{ fontSize: 10.5, lineHeight: 13 }, best && pop ? { color: look.ink } : null]}>
          {folder.name}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

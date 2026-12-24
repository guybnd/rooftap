// The folder that opens under a file and swallows it (HOUP-1130, Guy's picks
// drag A and fly A of Dec 23 2026). `FolderPicture` is one still drawing; this
// is the same drawing in two halves, so its front can tip open and a sheet of
// paper can drop in between. It is mounted only for a folder that may take a
// file: in the dock, and on a card while a file is carried over it.
import * as React from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming, Easing, runOnJS } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { FOLDER_CARRY, FOLDER_FLIGHT, FOLDER_OPEN, FOLDER_PAPER, FOLDER_PICTURE, FOLDER_PIVOT, folderPictureShapes, gulpAt, hueSwatch, isFolderFront, popSpring, popTile, springPhysics, type FolderFace, type FolderShape, type SectionHue } from '@homeup/core';
import { folderStage, folderStore, type CarriedFile } from '../lib/folder-stage';
import { boxLine } from '../lib/ink-line';
import { useThemeMaterial } from '../theme/theme-provider';
import { FolderGlyph, FolderPicture, useFolderPaint } from './folder-picture';
import type { LeadingTileIcon } from './leading-tile';

const { useFolderState, useSession: useFolderSession } = folderStore;
const OPEN = springPhysics(FOLDER_OPEN.open);
const SHUT = springPhysics(FOLDER_OPEN.shut);
const PAPER_CORNERS = { borderTopLeftRadius: 6, borderTopRightRadius: 7, borderBottomRightRadius: 5, borderBottomLeftRadius: 6 };
const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;

/** What a file's tile is filled with, and the ink on it, in the theme on screen. */
export function useFileTone(hue: SectionHue): { fill: string; ink: string; line: string } {
  const { pop, look, scheme } = useThemeMaterial();
  return React.useMemo(() => {
    if (pop) {
      const tile = popTile(hue, look);
      return { fill: tile.tile, ink: tile.glyph, line: look.ink };
    }
    const swatch = hueSwatch(hue, scheme);
    return { fill: swatch.tile, ink: swatch.glyph, line: swatch.glyph };
  }, [pop, look, scheme, hue]);
}

/** A file or a folder as a sheet of paper: its colour across the top, its picture under it. */
export function FilePaper({ item, ...size }: { item: CarriedFile; width: number; height: number }) {
  return item.folder ? <FolderSheet folder={item.folder} {...size} /> : <FileSheet hue={item.hue} Icon={item.Icon} {...size} />;
}

function FileSheet({ hue, Icon, ...size }: { hue: SectionHue; Icon: LeadingTileIcon; width: number; height: number }) {
  const { fill, line } = useFileTone(hue);
  return (
    <Paper {...size} fill={fill} line={line}>
      <Icon size={paperIcon(size.width)} color={line} strokeWidth={2.1} />
    </Paper>
  );
}

function FolderSheet({ folder, ...size }: { folder: FolderFace; width: number; height: number }) {
  const { pop, look } = useThemeMaterial();
  const { fill, ink } = useFolderPaint(folder.colour);
  const line = pop ? look.ink : ink;
  return (
    <Paper {...size} fill={fill} line={line}>
      <FolderGlyph icon={folder.icon} size={paperIcon(size.width)} color={line} />
    </Paper>
  );
}

const paperIcon = (width: number) => Math.round(width * 0.36);

function Paper({ width, height, fill, line, children }: { width: number; height: number; fill: string; line: string; children: React.ReactNode }) {
  return (
    <View style={{ width, height, backgroundColor: FOLDER_PAPER, ...boxLine(2, line, PAPER_CORNERS), overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '22%', backgroundColor: fill, borderBottomWidth: 2, borderBottomColor: line }} />
      <View style={{ marginTop: '18%' }}>
        {children}
      </View>
    </View>
  );
}

function Half({ shapes, size, height }: { shapes: FolderShape[]; size: number; height: number }) {
  return (
    <Svg width={size} height={height} viewBox={`0 0 ${FOLDER_PICTURE.width} ${FOLDER_PICTURE.height}`}>
      {shapes.map((s) => (
        <Path key={s.key} d={s.d} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} strokeLinecap="round" strokeLinejoin="round" transform={s.transform} />
      ))}
    </Svg>
  );
}

export interface FolderMotionPictureProps extends FolderFace {
  /** This folder's place: `p:<id>` on the page, `d:<id>` in the dock, `k:<id>` in a peek. It opens wider on the page and in a peek. */
  place: string;
  size: number;
  filled: boolean;
  /** Open whatever is over it (a peek). */
  open?: boolean;
}

/** The folder in two halves. It opens while its place is under the finger or takes the files. */
export function FolderMotionPicture({ icon, colour, place, size, filled, open: heldOpen = false }: FolderMotionPictureProps) {
  const [{ over, taking, gulp }] = React.useState(folderStage);
  const paint = useFolderPaint(colour);
  const files = useFolderSession()?.files;
  const height = Math.round((size * FOLDER_PICTURE.height) / FOLDER_PICTURE.width);
  const [behind, front] = React.useMemo(() => {
    const shapes = folderPictureShapes({ icon, colour }, paint, { filled, size });
    return [shapes.filter((s) => !isFolderFront(s)), shapes.filter(isFolderFront)];
  }, [icon, colour, paint, filled, size]);
  const grow = /^[pk]:/.test(place) ? FOLDER_OPEN.growCard : 0;
  const open = useSharedValue(0);
  useAnimatedReaction(
    () => over.value === place || taking.value === place,
    (on, was) => {
      if (on !== (was ?? false)) open.value = withSpring(on ? 1 : 0, on ? OPEN : SHUT);
    },
    [place]
  );
  const wasHeld = React.useRef(false);
  React.useEffect(() => {
    if (heldOpen === wasHeld.current) return;
    wasHeld.current = heldOpen;
    open.value = withSpring(heldOpen ? 1 : 0, heldOpen ? OPEN : SHUT);
  }, [heldOpen, open]);
  const whole = useAnimatedStyle(() => {
    const k = 1 + grow * open.value;
    const g = taking.value === place ? gulpAt(gulp.value) : { x: 1, y: 1 };
    return { transform: [{ scaleX: k * g.x }, { scaleY: k * g.y }] };
  }, [grow, place]);
  const flap = useAnimatedStyle(() => {
    const o = Math.min(FOLDER_OPEN.most, Math.max(FOLDER_OPEN.least, open.value));
    return { transform: [{ perspective: size * 3 }, { rotateX: `${o * FOLDER_OPEN.tiltDeg}deg` }, { scaleY: 1 - o * FOLDER_OPEN.squash }] };
  }, [size]);
  return (
    <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[{ width: size, height, transformOrigin: ['50%', height * FOLDER_PIVOT.picture, 0] }, whole]}>
      <Half shapes={behind} size={size} height={height} />
      {files?.slice(0, FOLDER_CARRY.shown).map((file, i) => <PaperInSlot key={file.key} index={i} file={file} place={place} size={size} height={height} />)}
      <Animated.View style={[FILL, { transformOrigin: ['50%', height * FOLDER_PIVOT.front, 0] }, flap]}>
        <Half shapes={front} size={size} height={height} />
      </Animated.View>
    </Animated.View>
  );
}

/** A file's paper on its last bit of way, behind the folder's front. */
function PaperInSlot({ index, file, place, size, height }: { index: number; file: CarriedFile; place: string; size: number; height: number }) {
  const [{ taking, drops }] = React.useState(folderStage);
  const h = height * 0.84;
  const style = useAnimatedStyle(() => {
    const p = taking.value === place ? (drops.value[index] ?? 0) : 0;
    const { dropFrom, dropTo } = FOLDER_FLIGHT;
    return { opacity: p > 0 && p < 1 ? 1 : 0, transform: [{ translateY: ((dropFrom + (dropTo - dropFrom) * p * p) / 100) * h }] };
  }, [index, place, h]);
  return (
    <Animated.View style={[{ position: 'absolute', left: size * 0.21, top: height * 0.08 }, style]}>
      <FilePaper item={file} width={size * 0.58} height={h} />
    </Animated.View>
  );
}

/** A folder card's picture: the still drawing, or the one that moves while a file is near. */
export function FolderCardPicture({ id, icon, colour, size, filled }: FolderFace & { id: string; size: number; filled: boolean }) {
  const state = useFolderState(id);
  // The files are on their way: what the folder holds shows as they land.
  const was = React.useRef(filled);
  if (state !== 'taking') was.current = filled;
  if (!state) return <FolderPicture icon={icon} colour={colour} size={size} filled={filled} />;
  return <FolderMotionPicture icon={icon} colour={colour} place={`p:${id}`} size={size} filled={was.current} />;
}

const LINE_OUT_MS = 90;
const LINE_IN = springPhysics(popSpring(0.75, 0.55));

/** What a folder holds. It waits while files fly in, then the new count rolls up. */
export function FolderCardLine({ id, line, children }: { id: string; line: string; children: (line: string) => React.ReactNode }) {
  const state = useFolderState(id);
  const [shown, setShown] = React.useState(line);
  const waited = React.useRef(false);
  const rolling = React.useRef(false);
  const y = useSharedValue(0);
  const look = useSharedValue(1);
  if (state === 'taking') waited.current = true;
  // Nothing flew in: a new count just shows.
  if (!waited.current && !rolling.current && shown !== line) setShown(line);
  React.useEffect(() => {
    if (state === 'taking' || !waited.current) return;
    waited.current = false;
    if (shown === line) return;
    rolling.current = true;
    y.value = withTiming(-9, { duration: LINE_OUT_MS, easing: Easing.in(Easing.quad) });
    look.value = withTiming(0, { duration: LINE_OUT_MS }, () => {
      'worklet';
      runOnJS(setShown)(line);
    });
  }, [state, line, shown, y, look]);
  React.useEffect(() => {
    if (!rolling.current) return;
    rolling.current = false;
    y.value = 10;
    look.value = 1;
    y.value = withSpring(0, LINE_IN);
  }, [shown, y, look]);
  const style = useAnimatedStyle(() => ({ opacity: look.value, transform: [{ translateY: y.value }] }));
  // At rest it is just the line: no layer of its own.
  if (!state && !waited.current && !rolling.current && shown === line) return children(shown);
  return <Animated.View style={style}>{children(shown)}</Animated.View>;
}

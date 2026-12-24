// How Documents' files and folders are drawn when they are carried
// (HOUP-1130): a file's tile and sheet of paper, a folder's picture in the two
// halves that open (opening-picture.tsx), and both as what the shared parts take
// (`docFace`, `folderTarget`).
import * as React from 'react';
import Svg, { Path } from 'react-native-svg';
import { FOLDER_PICTURE, folderPictureShapes, hueSwatch, isFolderFront, popTile, sheetIcon, type CarriedFolderFace, type CarryFace, type DockTarget, type FileFace, type FolderFace, type FolderShape, type SectionHue } from '@homeup/core';
import { useTilePaint } from '../lib/tile-paint';
import { useThemeMaterial } from '../theme/theme-provider';
import { FolderGlyph, FolderPicture } from './folder-picture';
import { LeadingTile, type LeadingTileIcon } from './leading-tile';
import { OpeningPicture, SheetOfPaper, TargetPicture } from './opening-picture';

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

/** A file or a folder as the shared parts draw it: its tile or picture on a card, and its sheet of paper. */
export function docFace(face: FileFace | CarriedFolderFace): CarryFace {
  const { key, title, folder } = face;
  return folder
    ? { key, title, lead: <FolderPicture {...folder} size={36} />, sheet: (size) => <FolderSheet folder={folder} {...size} /> }
    : { key, title, lead: <LeadingTile hue={face.hue} Icon={face.Icon} size="md" />, sheet: (size) => <FileSheet hue={face.hue} Icon={face.Icon} {...size} /> };
}

/** A folder as something to drop on or look into. */
export function folderTarget({ id, name, icon, colour, filled }: FolderFace & { id: string; name: string; filled: boolean }): DockTarget {
  return { id, name, picture: (at) => <FolderMotionPicture icon={icon} colour={colour} filled={filled} {...at} /> };
}

function FileSheet({ hue, Icon, ...size }: { hue: SectionHue; Icon: LeadingTileIcon; width: number; height: number }) {
  const { fill, line } = useFileTone(hue);
  return (
    <SheetOfPaper {...size} fill={fill} line={line}>
      <Icon size={sheetIcon(size.width)} color={line} strokeWidth={2.1} />
    </SheetOfPaper>
  );
}

function FolderSheet({ folder, ...size }: { folder: FolderFace; width: number; height: number }) {
  const { pop, look } = useThemeMaterial();
  const { fill, ink } = useTilePaint(folder.colour);
  const line = pop ? look.ink : ink;
  return (
    <SheetOfPaper {...size} fill={fill} line={line}>
      <FolderGlyph icon={folder.icon} size={sheetIcon(size.width)} color={line} />
    </SheetOfPaper>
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
  place: string;
  size: number;
  filled: boolean;
  open?: boolean;
}

/** The folder in two halves. It opens while its place is under the finger or takes the files. */
export function FolderMotionPicture({ icon, colour, filled, size, ...at }: FolderMotionPictureProps) {
  const paint = useTilePaint(colour);
  const height = Math.round((size * FOLDER_PICTURE.height) / FOLDER_PICTURE.width);
  const [behind, front] = React.useMemo(() => {
    const shapes = folderPictureShapes({ icon, colour }, paint, { filled, size });
    return [shapes.filter((s) => !isFolderFront(s)), shapes.filter(isFolderFront)].map((half) => <Half shapes={half} size={size} height={height} />);
  }, [icon, colour, paint, filled, size, height]);
  return <OpeningPicture {...at} size={size} height={height} behind={behind} front={front} />;
}

/** A folder card's picture: the still drawing, or the one that moves while a file is near. */
export function FolderCardPicture({ id, filled, ...folder }: FolderFace & { id: string; size: number; filled: boolean }) {
  return (
    <TargetPicture place={`p:${id}`} shows={filled}>
      {(moving, holds) => (moving ? <FolderMotionPicture {...folder} place={`p:${id}`} filled={holds} /> : <FolderPicture {...folder} filled={holds} />)}
    </TargetPicture>
  );
}

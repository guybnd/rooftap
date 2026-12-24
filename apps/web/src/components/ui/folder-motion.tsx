"use client";

// How Documents' files and folders are drawn when they are carried
// (HOUP-1131): a file's tile and sheet of paper, a folder's picture in the two
// halves that open (opening-picture.tsx), and both as what the shared parts take
// (`docFace`, `folderTarget`). Phone twin: folder-motion.tsx in @homeup/ui.
import { useMemo } from "react";
import { FOLDER_PICTURE, folderCardLineParts, folderPictureShapes, isFolderFront, isPopTheme, popTile, sheetIcon, type CarriedFolderFace, type CarryFace, type CarryTarget, type FileFace, type FolderFace, type FolderShape } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { FolderGlyph, FolderPicture } from "@/components/ui/folder-picture";
import { LeadingTile } from "@/components/ui/leading-tile";
import { OpeningPicture, PICTURE_BOX, SheetOfPaper, TargetLine, TargetPicture } from "@/components/ui/opening-picture";
import { usePopLook } from "@/hooks/use-pop-look";
import { useTilePaint } from "@/hooks/use-tile-paint";
import { cn } from "@/lib/utils";

const { height: DRAWN_H, width: DRAWN_W } = FOLDER_PICTURE;
const heightOf = (size: number) => Math.round((size * DRAWN_H) / DRAWN_W);

/** A file or a folder as the shared parts draw it: its tile or picture on a card, and its sheet of paper. */
export function docFace(face: FileFace | CarriedFolderFace): CarryFace {
  const { key, title, folder } = face;
  return folder
    ? { key, title, lead: <FolderPicture {...folder} size={36} className="shrink-0" />, sheet: (size) => <FolderSheet folder={folder} {...size} /> }
    : { key, title, lead: <LeadingTile hue={face.hue} Icon={face.Icon} size="md" />, sheet: (size) => <FileSheet file={face} {...size} /> };
}

/** A folder as something to look into. */
export function folderTarget({ id, ...folder }: FolderFace & { id: string; filled: boolean }): CarryTarget {
  return { id, picture: ({ open = false, ...at }) => <FolderMotionPicture {...folder} {...at} open={open} /> };
}

function FileSheet({ file: { hue, Icon }, ...size }: { file: FileFace; width: number; height: number }) {
  const { theme } = useTheme();
  const look = usePopLook();
  const pop = isPopTheme(theme);
  const icon = sheetIcon(size.width);
  return (
    <span data-hue={hue} className="contents">
      <SheetOfPaper {...size} fill={pop ? popTile(hue, look).tile : "var(--hue-tile)"} line={pop ? look.ink : "var(--hue-glyph)"}>
        <Icon style={{ width: icon, height: icon }} strokeWidth={2.1} />
      </SheetOfPaper>
    </span>
  );
}

function FolderSheet({ folder, ...size }: { folder: FolderFace; width: number; height: number }) {
  const { theme } = useTheme();
  const look = usePopLook();
  const paint = useTilePaint(folder.colour);
  return (
    <SheetOfPaper {...size} fill={paint.fill} line={isPopTheme(theme) ? look.ink : paint.ink}>
      <FolderGlyph icon={folder.icon} size={sheetIcon(size.width)} />
    </SheetOfPaper>
  );
}

function Half({ shapes, className }: { shapes: FolderShape[]; className?: string }) {
  return (
    <svg aria-hidden viewBox={`0 0 ${DRAWN_W} ${DRAWN_H}`} className={cn("block size-full overflow-visible", className)} strokeLinecap="round" strokeLinejoin="round">
      {shapes.map((s) => (
        <path key={s.key} d={s.d} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} transform={s.transform} />
      ))}
    </svg>
  );
}

/** The folder in two halves. It opens while `open`. */
export function FolderMotionPicture({ icon, colour, size, filled, ...at }: FolderFace & { place: string; size: number; filled: boolean; open: boolean }) {
  const paint = useTilePaint(colour);
  const [behind, front] = useMemo(() => {
    const shapes = folderPictureShapes({ icon, colour }, paint, { filled, size });
    return [shapes.filter((s) => !isFolderFront(s)), shapes.filter(isFolderFront)];
  }, [icon, colour, paint, filled, size]);
  return <OpeningPicture {...at} size={size} height={heightOf(size)} behind={<Half shapes={behind} />} front={<Half shapes={front} />} />;
}

/** A folder's picture where files can be dropped: the still drawing, or the one that moves once a file has been over it. */
export function FolderPlacePicture({ place, size, filled, ...look }: FolderFace & { place: string; size: number; filled: boolean }) {
  return (
    <span aria-hidden {...PICTURE_BOX} className="relative block shrink-0" style={{ width: size, height: heightOf(size) }}>
      <TargetPicture place={place} shows={filled}>
        {({ moving, open, shows }) => (moving ? <FolderMotionPicture {...look} place={place} size={size} filled={shows} open={open} /> : <FolderPicture {...look} size={size} filled={shows} className="block" />)}
      </TargetPicture>
    </span>
  );
}

/** What a folder says it holds. A long file name is cut short, its day never is. */
export function FolderPlaceLine(props: { place: string; line: string; className?: string }) {
  return (
    <TargetLine {...props}>
      {(line) => {
        const { words, day } = folderCardLineParts(line);
        return (
          <>
            <span className="truncate">{words}</span>
            {day && <span className="shrink-0 whitespace-pre">{day}</span>}
          </>
        );
      }}
    </TargetLine>
  );
}

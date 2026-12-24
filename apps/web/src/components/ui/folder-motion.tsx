"use client";

// The folder that opens under a file and swallows it (HOUP-1131, Guy's picks
// web A and fly A of Dec 23 2026). `FolderPicture` is one still drawing; this
// is the same drawing in two halves, so its front can tip open and a sheet of
// paper can drop in between. It is mounted only once a file is over a folder.
// Opening is a CSS transition, so it costs the page nothing; the paper and
// the gulp are drawn by the frame loop in folder-drag.tsx. Phone twin, with
// the same numbers: folder-motion.tsx in @homeup/ui.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  FOLDER_CARRY,
  FOLDER_OPEN,
  FOLDER_PAPER,
  FOLDER_PICTURE,
  FOLDER_PIVOT,
  folderPictureShapes,
  isFolderFront,
  isPopTheme,
  popSpring,
  popTile,
  springCss,
  type FileFace,
  type FolderFace,
  type FolderShape,
  folderCardLineParts,
} from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { FolderGlyph, FolderPicture, useFolderPaint } from "@/components/ui/folder-picture";
import { usePopLook } from "@/hooks/use-pop-look";
import { LeadingTile } from "@/components/ui/leading-tile";
import { drawn, folderStore, type CarriedItem } from "@/lib/folder-stage";
import { cn } from "@/lib/utils";

const OPEN = springCss(FOLDER_OPEN.open);
const SHUT = springCss(FOLDER_OPEN.shut);
const { height: DRAWN_H, width: DRAWN_W } = FOLDER_PICTURE;

/** A file or a folder as a sheet of paper: its colour across the top, its picture under it. */
export function FilePaper({ item, width, height }: { item: CarriedItem; width: number; height: number }) {
  const { theme } = useTheme();
  const look = usePopLook();
  const pop = isPopTheme(theme);
  const paint = useFolderPaint(item.folder?.colour ?? "grey");
  const line = pop ? look.ink : item.folder ? paint.ink : "var(--hue-glyph)";
  const band = item.folder ? paint.fill : pop ? popTile(item.hue, look).tile : "var(--hue-tile)";
  const icon = Math.round(width * 0.36);
  return (
    <span
      data-hue={item.folder ? undefined : item.hue}
      className="relative flex items-center justify-center overflow-hidden rounded-[6px_7px_5px_6px] border-2"
      style={{ width, height, backgroundColor: FOLDER_PAPER, borderColor: line, color: line }}
    >
      <span className="absolute inset-x-0 top-0 h-[22%] border-b-2" style={{ backgroundColor: band, borderColor: line }} />
      <span className="mt-[18%]">{item.folder ? <FolderGlyph icon={item.folder.icon} size={icon} /> : <item.Icon style={{ width: icon, height: icon }} strokeWidth={2.1} />}</span>
    </span>
  );
}

/** What a file's or folder's card shows: its tile or picture, then its name. */
export function FileCardFace({ item }: { item: CarriedItem | FileFace }) {
  return (
    <>
      {item.folder ? <FolderPicture {...item.folder} size={36} className="shrink-0" /> : <LeadingTile hue={item.hue} Icon={item.Icon} size="md" />}
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{item.title}</span>
    </>
  );
}

/** A card that floats over the page. Its size is its own. */
export const FLOATING_CARD = "folder-carry absolute flex items-center gap-2.5 rounded-[17px_19px_16px_20px] px-2.5 text-foreground";

function Half({ shapes, className }: { shapes: FolderShape[]; className?: string }) {
  return (
    <svg aria-hidden viewBox={`0 0 ${DRAWN_W} ${DRAWN_H}`} className={cn("block size-full overflow-visible", className)} strokeLinecap="round" strokeLinejoin="round">
      {shapes.map((s) => (
        <path key={s.key} d={s.d} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} transform={s.transform} />
      ))}
    </svg>
  );
}

/** The folder in two halves. It opens while `open`: more on the page (`p:`) and in a peek (`k:`) than in the side list. */
export function FolderMotionPicture({ icon, colour, place, size, filled, open }: FolderFace & { place: string; size: number; filled: boolean; open: boolean }) {
  const paint = useFolderPaint(colour);
  const height = Math.round((size * DRAWN_H) / DRAWN_W);
  const files = folderStore.useSession()?.files;
  const [behind, front] = useMemo(() => {
    const shapes = folderPictureShapes({ icon, colour }, paint, { filled, size });
    return [shapes.filter((s) => !isFolderFront(s)), shapes.filter(isFolderFront)];
  }, [icon, colour, paint, filled, size]);
  const whole = useRef<HTMLSpanElement>(null);
  // It is drawn shut first, so that opening is a move and not where it starts.
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    void whole.current?.offsetWidth;
    setOpened(open);
  }, [open]);
  useLayoutEffect(() => {
    const node = whole.current;
    if (!node) return;
    drawn.pictures.set(place, node);
    return () => void drawn.pictures.delete(place);
  }, [place]);
  const spring = opened ? OPEN : SHUT;
  const o = opened ? 1 : 0;
  const move = (property: string) => ({ transitionProperty: property, transitionDuration: `${spring.ms}ms`, transitionTimingFunction: spring.easing });
  const grow = /^[pk]:/.test(place) ? FOLDER_OPEN.growCard : FOLDER_OPEN.grow;
  return (
    <span ref={whole} data-open={opened || undefined} className="absolute inset-0 block" style={{ transformOrigin: `50% ${FOLDER_PIVOT.picture * 100}%`, scale: String(1 + grow * o), ...move("scale") }}>
      <Half shapes={behind} />
      {files?.slice(0, FOLDER_CARRY.shown).map((item, i) => (
        <span key={item.key} data-slot-paper={i} className="absolute opacity-0" style={{ left: size * 0.21, top: height * 0.08 }}>
          <FilePaper item={item} width={size * 0.58} height={height * 0.84} />
        </span>
      ))}
      <span
        className="absolute inset-0 block"
        style={{ transformOrigin: `50% ${FOLDER_PIVOT.front * 100}%`, transform: `perspective(${size * 3}px) rotateX(${o * FOLDER_OPEN.tiltDeg}deg) scaleY(${1 - o * FOLDER_OPEN.squash})`, ...move("transform") }}
      >
        <Half shapes={front} />
      </span>
    </span>
  );
}

/** A folder's picture where files can be dropped: the still drawing, or the one that moves once a file has been over it. */
export function FolderPlacePicture({ place, icon, colour, size, filled }: FolderFace & { place: string; size: number; filled: boolean }) {
  const state = folderStore.useFolderState(place);
  // The files are on their way: what the folder holds shows as they land.
  const holds = state === "taking" || state === "waits";
  const [was, setWas] = useState(filled);
  if (!holds && was !== filled) setWas(filled);
  const height = Math.round((size * DRAWN_H) / DRAWN_W);
  return (
    <span aria-hidden data-folder-picture className="relative block shrink-0" style={{ width: size, height }}>
      {!state || state === "waits" ? (
        <FolderPicture icon={icon} colour={colour} size={size} filled={was} className="block" />
      ) : (
        <FolderMotionPicture icon={icon} colour={colour} place={place} size={size} filled={was} open={state !== "near"} />
      )}
    </span>
  );
}

const LINE_OUT_MS = 90;
const LINE_IN = springCss(popSpring(0.75, 0.55));

/** What a folder holds. It waits while files fly in, then the new count rolls up. */
export function FolderPlaceLine({ place, line, className }: { place: string; line: string; className?: string }) {
  const state = folderStore.useFolderState(place);
  const holds = state === "taking" || state === "waits";
  const [shown, setShown] = useState(line);
  // Files flew in, so the new count rolls instead of just showing.
  const [rolls, setRolls] = useState(false);
  if (holds && !rolls) setRolls(true);
  if (!holds && !rolls && shown !== line) setShown(line);
  const { words, day } = folderCardLineParts(shown);
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = text.current;
    if (!rolls || holds || !node) return;
    const settle = () => {
      setShown(line);
      setRolls(false);
    };
    if (shown === line || !node.animate) return settle();
    const out = node.animate({ opacity: [1, 0], transform: ["none", "translateY(-9px)"] }, { duration: LINE_OUT_MS, easing: "ease-in", fill: "forwards" });
    out.onfinish = () => {
      settle();
      node.animate({ transform: ["translateY(10px)", "none"] }, { duration: LINE_IN.ms, easing: LINE_IN.easing });
    };
    return () => {
      out.onfinish = null;
      out.cancel();
    };
  }, [rolls, holds, shown, line]);
  return (
    // A long file name is cut short, its day never is.
    <span ref={text} className={cn("flex", className)}>
      <span className="truncate">{words}</span>
      {day && <span className="shrink-0 whitespace-pre">{day}</span>}
    </span>
  );
}

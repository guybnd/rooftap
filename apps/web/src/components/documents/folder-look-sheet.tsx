"use client";

// The New folder and Edit folder sheet (HOUP-1127, Guy's pick A of Dec 23
// 2026): the folder drawn large, its name, an Automatic chip, 21 pictures and
// ten colours. What each tap does is core's useFolderLookSheet. Phone twin:
// FolderLookSheet in @homeup/ui.
import { useEffect, useRef, type CSSProperties, type RefObject } from "react";
import {
  FOLDER_COLOURS,
  FOLDER_ICONS,
  FOLDER_ICON_LABELS,
  FOLDER_TONES,
  isPopTheme,
  popSpring,
  springCss,
  useFolderLookSheet,
  type FolderColour,
  type FolderFace,
  type FolderIcon,
  type FolderLookSheetProps,
} from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FolderGlyph, FolderPicture, useFolderPaint } from "@/components/ui/folder-picture";
import { Check, Sparkles } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { stickerAttrs } from "@/components/ui/sticker";
import { usePopLook } from "@/hooks/use-pop-look";
import { cn } from "@/lib/utils";

// The quiet tile by its colour token: under Pop a button with the bg-muted
// class turns into a full sticker (globals.css), and 21 of those would shout.
const QUIET = "bg-(--muted) text-foreground hover:bg-accent";

const POP_IN = springCss(popSpring(0.8, 0.45));

/** The folder as it will look, with a small jump each time its face changes. */
function BigFolder({ icon, colour }: FolderFace) {
  const ref = useRef<HTMLSpanElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    ref.current?.animate?.([{ transform: "scale(0.72)" }, { transform: "none" }], { duration: POP_IN.ms, easing: POP_IN.easing });
  }, [icon, colour]);
  return (
    <span ref={ref} className="shrink-0">
      <FolderPicture icon={icon} colour={colour} size={112} />
    </span>
  );
}

function IconButton({ icon, colour, on, pop, onPick }: { icon: FolderIcon; colour: FolderColour; on: boolean; pop: boolean; onPick: () => void }) {
  const paint = useFolderPaint(colour);
  const box = "grid aspect-square place-items-center rounded-[13px_15px_12px_16px] border-[2.5px] border-transparent";
  const picked: CSSProperties = { backgroundColor: paint.fill, color: paint.ink, ...(pop ? { borderColor: paint.ink } : null) };
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={FOLDER_ICON_LABELS[icon]}
      title={FOLDER_ICON_LABELS[icon]}
      onClick={onPick}
      {...(on ? stickerAttrs({ drop: "s" }, box, picked) : { className: cn(box, QUIET) })}
    >
      <FolderGlyph icon={icon} />
    </button>
  );
}

function ColourButton({ colour, on, pop, onPick }: { colour: FolderColour; on: boolean; pop: boolean; onPick: () => void }) {
  const paint = useFolderPaint(colour);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={FOLDER_TONES[colour].label}
      title={FOLDER_TONES[colour].label}
      onClick={onPick}
      // 30 px to the eye, 44 to the finger.
      className="relative grid size-[30px] place-items-center rounded-[10px_13px_9px_14px] after:absolute after:-inset-x-0.5 after:-inset-y-[7px]"
      // The soft looks fill a folder with a tint too faint to tell ten apart by,
      // so their swatches wear the strong shade.
      style={pop ? { backgroundColor: paint.fill, color: paint.ink, border: `2.5px solid ${paint.ink}` } : { backgroundColor: paint.ink, color: paint.fill }}
    >
      {on && <Check className="size-[15px]" strokeWidth={2.6} />}
    </button>
  );
}

function AutomaticChip({ on, pop, onPress }: { on: boolean; pop: boolean; onPress: () => void }) {
  const look = usePopLook();
  const box = "inline-flex h-[30px] items-center gap-1.5 rounded-2xl px-3 text-[13px] font-semibold";
  const lit = on && pop;
  const fill = look.dark ? look.blocks[look.fixed.accent] : look.today;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onPress}
      {...(lit
        ? stickerAttrs({ drop: "s" }, box, { backgroundColor: fill, color: look.ink, border: `2px solid ${look.ink}` })
        : { className: cn(box, on ? "bg-primary/15 text-primary" : QUIET) })}
    >
      <Sparkles className="size-3.5" />
      Automatic
    </button>
  );
}

function FolderLookForm({ focusAt, typing, ...props }: FolderLookSheetProps & { focusAt: RefObject<HTMLElement | null>; typing: boolean }) {
  const { onOpenChange, looks } = props;
  const sheet = useFolderLookSheet(props);
  const pop = isPopTheme(useTheme().theme);
  return (
    <form
      className="px-4 pb-2 pt-1 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        sheet.save();
      }}
    >
      <div className="mb-3 flex items-center gap-[18px]">
        {looks && <BigFolder {...sheet.face} />}
        <div className="min-w-0 flex-1 space-y-2">
          <h2 ref={typing ? undefined : (focusAt as RefObject<HTMLHeadingElement | null>)} tabIndex={-1} className="text-base font-semibold text-foreground outline-none">
            {sheet.title}
          </h2>
          <Input
            value={sheet.draft.name}
            onChange={(e) => sheet.change({ type: "name", name: e.target.value })}
            placeholder="Name"
            aria-label="Folder name"
            autoComplete="off"
            ref={typing ? (focusAt as RefObject<HTMLInputElement | null>) : undefined}
            className="h-11"
          />
        </div>
      </div>

      {looks && (
        <>
          <AutomaticChip on={sheet.automatic} pop={pop} onPress={() => sheet.change({ type: "automatic" })} />
          <div role="radiogroup" aria-label="Picture" className="my-2.5 grid grid-cols-7 gap-[7px]">
            {FOLDER_ICONS.map((icon) => (
              <IconButton key={icon} icon={icon} colour={sheet.face.colour} on={sheet.face.icon === icon} pop={pop} onPick={() => sheet.change({ type: "icon", icon })} />
            ))}
          </div>
          <div role="radiogroup" aria-label="Colour" className="flex justify-between">
            {FOLDER_COLOURS.map((colour) => (
              <ColourButton key={colour} colour={colour} on={sheet.face.colour === colour} pop={pop} onPick={() => sheet.change({ type: "colour", colour })} />
            ))}
          </div>
        </>
      )}

      <div className="mt-4 flex gap-2.5">
        <Button type="button" variant="outline" className="h-[42px] flex-1" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" className="h-[42px] flex-1" disabled={!sheet.canSave}>
          {sheet.submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function FolderLookSheet(props: FolderLookSheetProps) {
  const focusAt = useRef<HTMLElement>(null);
  // Someone changing a picture did not come to type: the title takes the focus, so no keyboard covers the pictures.
  const typing = !props.folder || !props.looks;
  return (
    <BottomSheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      overlayClassName="bg-black/40"
      // Same finish as FolderMoveSheet: a sheet on phones, a centred card on desktop.
      className={cn(
        "rounded-t-2xl border-t border-border bg-popover/95 text-popover-foreground shadow-2xl shadow-black/50 backdrop-blur-xl",
        "pb-[max(0.75rem,env(safe-area-inset-bottom))]",
        "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:pb-0",
      )}
      handleClassName="sm:hidden"
      popupProps={{ "aria-label": props.folder ? "Edit folder" : "New folder", initialFocus: focusAt }}
    >
      {/* Mounts with the sheet's content, so each opening starts from its folder. */}
      <FolderLookForm {...props} focusAt={focusAt} typing={typing} />
    </BottomSheet>
  );
}

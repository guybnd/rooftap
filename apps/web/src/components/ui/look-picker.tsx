"use client";

// How a person picks the look of a thing of theirs (HOUP-1127, HOUP-1196, Guy's
// pick icon A of Dec 23 2026): a grid of pictures, seven across, a row of the
// ten tile colours, and the thing drawn large with a small jump at each change.
// The page passes in its set of pictures and draws one (Documents: folder
// pictures). Phone twin: look-picker.tsx in @homeup/ui.
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { LOOK_PICKER, TILE_COLOURS, TILE_TONES, isPopTheme, springCss, type TileColour } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { Check } from "@/components/ui/icons";
import { QUIET_FILL } from "@/components/ui/pick-chip";
import { stickerAttrs } from "@/components/ui/sticker";
import { useTilePaint } from "@/hooks/use-tile-paint";
import { prefersStillMotion } from "@/lib/still-motion";
import { cn } from "@/lib/utils";

const JUMP = springCss(LOOK_PICKER.jump);

/** The thing as it will look. It jumps each time `of` changes. */
export function JumpsOnChange({ of, children }: { of: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (prefersStillMotion()) return;
    ref.current?.animate?.([{ transform: `scale(${LOOK_PICKER.jumpFrom})` }, { transform: "none" }], { duration: JUMP.ms, easing: JUMP.easing });
  }, [of]);
  return (
    <span ref={ref} className="shrink-0">
      {children}
    </span>
  );
}

function IconButton({ label, colour, on, pop, onPick, children }: { label: string; colour: TileColour; on: boolean; pop: boolean; onPick: () => void; children: ReactNode }) {
  const paint = useTilePaint(colour);
  const box = "grid aspect-square place-items-center rounded-[13px_15px_12px_16px] border-[2.5px] border-transparent";
  const picked: CSSProperties = { backgroundColor: paint.fill, color: paint.ink, ...(pop ? { borderColor: paint.ink } : null) };
  return (
    <button type="button" role="radio" aria-checked={on} aria-label={label} title={label} onClick={onPick} {...(on ? stickerAttrs({ drop: "s" }, box, picked) : { className: cn(box, QUIET_FILL) })}>
      {children}
    </button>
  );
}

export interface IconPickerProps<T extends string> {
  icons: readonly { id: T; label: string }[];
  /** One picture of the set, 20 px, in the text colour around it. */
  draw: (icon: T) => ReactNode;
  picked: T;
  colour: TileColour;
  onPick: (icon: T) => void;
}

export function IconPicker<T extends string>({ icons, draw, picked, colour, onPick }: IconPickerProps<T>) {
  const pop = isPopTheme(useTheme().theme);
  return (
    <div role="radiogroup" aria-label="Picture" className="my-2.5 grid" style={{ gridTemplateColumns: `repeat(${LOOK_PICKER.across}, minmax(0, 1fr))`, gap: LOOK_PICKER.gap }}>
      {icons.map(({ id, label }) => (
        <IconButton key={id} label={label} colour={colour} on={picked === id} pop={pop} onPick={() => onPick(id)}>
          {draw(id)}
        </IconButton>
      ))}
    </div>
  );
}

function ColourButton({ colour, on, pop, onPick }: { colour: TileColour; on: boolean; pop: boolean; onPick: () => void }) {
  const paint = useTilePaint(colour);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={TILE_TONES[colour].label}
      title={TILE_TONES[colour].label}
      onClick={onPick}
      // 30 px to the eye, 44 to the finger.
      className="relative grid size-[30px] place-items-center rounded-[10px_13px_9px_14px] after:absolute after:-inset-x-0.5 after:-inset-y-[7px]"
      // The soft looks fill a tile with a tint too faint to tell ten apart by, so
      // their swatches wear the strong shade.
      style={pop ? { backgroundColor: paint.fill, color: paint.ink, border: `2.5px solid ${paint.ink}` } : { backgroundColor: paint.ink, color: paint.fill }}
    >
      {on && <Check className="size-[15px]" strokeWidth={2.6} />}
    </button>
  );
}

export function ColourPicker({ picked, onPick }: { picked: TileColour; onPick: (colour: TileColour) => void }) {
  const pop = isPopTheme(useTheme().theme);
  return (
    <div role="radiogroup" aria-label="Colour" className="flex justify-between">
      {TILE_COLOURS.map((colour) => (
        <ColourButton key={colour} colour={colour} on={picked === colour} pop={pop} onPick={() => onPick(colour)} />
      ))}
    </div>
  );
}

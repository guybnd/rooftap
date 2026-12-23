"use client";

// The moves under an item sheet's title (Guy's pick S3, HOUP-926): Done,
// Tomorrow, Later and Comment, so the things you came to do sit above the
// details. Under Pop they wear the held row's sticker colours (core
// POP_LIFT.actFill) in the sheet size; other looks get a plain outlined pill.
// The look lives in globals.css under [data-slot="item-move"].
// Phone twin: packages/ui/src/components/item-moves.tsx.
import * as React from "react";
import { usePopLook } from "@/hooks/use-pop-look";
import type { IconComponent } from "@/components/ui/icons";
import { ITEM_MOVES, POP_LIFT, popPick } from "@homeup/core";
import { tick } from "@/lib/haptics";

export interface ItemMove {
  id: string;
  label: string;
  Icon: IconComponent;
  /** The sticker colour, from the held row's moves. */
  kind: keyof typeof POP_LIFT.actFill;
  onPress: () => void;
}

/** A row of moves for a sheet's band (ItemSheet `bandExtra`). */
export function ItemMoves({ moves }: { moves: ItemMove[] }) {
  const look = usePopLook();
  if (moves.length === 0) return null;
  return (
    <div role="toolbar" className="flex flex-wrap px-4" style={{ gap: ITEM_MOVES.gapPx, paddingBottom: ITEM_MOVES.bottomPx }}>
      {moves.map(({ id, label, Icon, kind, onPress }) => {
        const fill = POP_LIFT.actFill[kind];
        return (
          <button
            key={id}
            type="button"
            data-slot="item-move"
            onClick={() => {
              tick();
              onPress();
            }}
            className="inline-flex items-center rounded-full border border-border bg-card font-semibold text-foreground hover:bg-accent/30"
            style={
              {
                height: ITEM_MOVES.heightPx,
                paddingInline: ITEM_MOVES.padPx,
                gap: ITEM_MOVES.markGapPx,
                fontSize: ITEM_MOVES.fontPx,
                "--move-fill": popPick(look, fill),
              } as React.CSSProperties
            }
          >
            <Icon style={{ width: ITEM_MOVES.iconPx, height: ITEM_MOVES.iconPx }} strokeWidth={2.4} aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}

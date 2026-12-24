"use client";

import type { CarryFace } from "@homeup/core";

/** A card that floats over the page, in the hand and in a look inside. Its size is its own. */
export const FLOATING_CARD = "carry-card absolute flex items-center gap-2.5 rounded-[17px_19px_16px_20px] px-2.5 text-foreground";

/** What a carried card shows: its tile or picture, then its name. */
export function CarryCardFace({ item }: { item: Pick<CarryFace, "lead" | "title"> }) {
  return (
    <>
      {item.lead}
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{item.title}</span>
    </>
  );
}

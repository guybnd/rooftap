"use client";

// Tabs that hold an icon or numbers: a row of stickers, the picked one filled
// with the page's accent and pressed in (Guy's pick "two shapes",
// 2026-12-23). Its numbers are core STICKER_TAB and its Pop look is in
// globals.css under [data-slot="sticker-tab"]. Tabs of plain words are the
// joined bar, SegmentedControl. A screen never draws a tab row of its own
// (lib/tab-shapes.test.ts).
//
// Phone twins: features/settings/settings-tab-bar.tsx and the spending
// windows in features/costs/costs-glance.tsx.
import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface StickerTab<T extends string | number> {
  value: T;
  content: ReactNode;
  /** A tab that is a page of its own: a link, replacing the page in the history. */
  href?: string;
  /** The section hue its icon wears. */
  hue?: string;
}

export function StickerTabs<T extends string | number>({
  tabs,
  value,
  onPick,
  ariaLabel,
  fill = "panel",
  className,
  tabClassName,
}: {
  tabs: readonly StickerTab<T>[];
  /** The picked tab, or null when none is open. */
  value: T | null;
  /** Buttons only; a tab with `href` goes there. */
  onPick?: (value: T) => void;
  ariaLabel: string;
  /** What an unpicked sticker is filled with in Pop: the page's panel, or its button colour for tabs that hold numbers. */
  fill?: "panel" | "button";
  className?: string;
  /** The tab's own layout, and its look in themes without stickers. */
  tabClassName?: (on: boolean, index: number) => string;
}) {
  const links = tabs.some((t) => t.href);
  const Row = links ? "nav" : "div";
  return (
    <Row
      role={links ? undefined : "tablist"}
      aria-label={ariaLabel}
      data-slot="sticker-tabs"
      data-fill={fill}
      className={cn("grid", className)}
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((t, i) => {
        const on = t.value === value;
        const shared = {
          "data-slot": "sticker-tab",
          "data-picked": on ? "" : undefined,
          "data-hue": t.hue,
          className: cn("pop-press min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", tabClassName?.(on, i)),
        };
        return t.href ? (
          <Link key={t.value} href={t.href} replace aria-current={on ? "page" : undefined} {...shared}>
            {t.content}
          </Link>
        ) : (
          <button key={t.value} type="button" role="tab" aria-selected={on} onClick={() => onPick?.(t.value)} {...shared}>
            {t.content}
          </button>
        );
      })}
    </Row>
  );
}

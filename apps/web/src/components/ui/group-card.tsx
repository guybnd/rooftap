"use client";
// A group of rows as one raised card with its head inside (theme kit
// `groups: 'cards'`, Graphite's round 3 pick "aisle cards"). The card's look
// (radius, lit face, rest shadow, inset hairlines between rows) is
// lib/kit-css.ts, from core GRAPHITE_GROUP. A screen that groups rows asks
// `useGroupCards()` and, when it is on, puts the head, the list and the add
// row inside one GroupCard; the list inside drops its own frame.
// Phone twin: packages/ui group-card.tsx.
import { themeKit } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { EdgeLight } from "@/components/ui/edge-light";
import { cn } from "@/lib/utils";

/** Whether this theme draws a list's groups as cards with the head inside. */
export function useGroupCards(): boolean {
  const { theme } = useTheme();
  return themeKit(theme).groups === "cards";
}

/** The card. `sectionId` lights it with that section's edge light. */
export function GroupCard({ sectionId, className, children }: { sectionId?: string; className?: string; children: React.ReactNode }) {
  return (
    <div data-slot="group-card" className={cn("relative overflow-hidden", className)}>
      {sectionId && <EdgeLight sectionId={sectionId} />}
      {children}
    </div>
  );
}

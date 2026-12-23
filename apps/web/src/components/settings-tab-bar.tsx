"use client";

// The Settings tabs as five coloured tiles (Guy, 2026-11-08: the old
// segmented row read as a filter, and the page as drab). Each tab is its
// tile in its own hue (core SETTINGS_MENU_HUES) with its name under it. In Pop
// they are stickers (StickerTabs); elsewhere the open tab sits on a card with
// an outline in its hue. Phone width only: wide
// screens pick the tab in the left column (app-sidebar.tsx), which shows the
// same tiles. Native twin: apps/mobile/src/features/settings/settings-tab-bar.tsx.
import { Blocks, CircleUser, House, Info, Plug, type IconComponent } from "@/components/ui/icons";
import { SETTINGS_TABS, settingsMenuHue, settingsTabHref, type SettingsTabId } from "@homeup/core";
import { LeadingTile } from "@/components/ui/leading-tile";
import { StickerTabs } from "@/components/ui/sticker-tabs";
import { cn } from "@/lib/utils";

export const SETTINGS_TAB_ICONS: Record<SettingsTabId, IconComponent> = {
  you: CircleUser,
  house: House,
  tiles: Blocks,
  connected: Plug,
  about: Info,
};

export function SettingsTabBar({ active, className }: { active: SettingsTabId; className?: string }) {
  return (
    <StickerTabs
      ariaLabel="Settings"
      className={cn("gap-1", className)}
      value={active}
      tabs={SETTINGS_TABS.map((tab) => {
        const hue = settingsMenuHue(tab.id);
        return {
          value: tab.id,
          href: settingsTabHref(tab.id),
          hue,
          content: (
            <>
              <LeadingTile hue={hue} Icon={SETTINGS_TAB_ICONS[tab.id]} size="lg" />
              <span className="max-w-full truncate">{tab.label}</span>
            </>
          ),
        };
      })}
      tabClassName={(on) =>
        cn(
          "flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-[1rem] border-[1.5px] px-0.5 py-2 text-xs font-semibold transition-colors duration-[var(--motion-fast)]",
          on ? "border-[var(--hue-glyph)] bg-card text-foreground shadow-[var(--card-shadow)]" : "border-transparent text-muted-foreground hover:bg-card/60"
        )
      }
    />
  );
}

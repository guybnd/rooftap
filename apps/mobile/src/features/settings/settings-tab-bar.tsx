// The Settings tabs as five coloured tiles (Guy, 2026-11-08: the old
// segmented row read as a filter, and the page as drab). Each tab is its
// tile in its own hue (core SETTINGS_MENU_HUES) with its name under it; the
// open tab sits on a card with an outline in its hue.
// Web twin: apps/web/src/components/settings-tab-bar.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Blocks, CircleUser, House, Info, Plug, type IconComponent } from '@homeup/ui/src/icons';
import { LeadingTile, PopPressable, Text, cn, haptics, stickerStyle, usePopInk, usePopPage, useThemeMaterial } from '@homeup/ui';
import { SETTINGS_TABS, STICKER_TAB, hueSwatch, settingsMenuHue, type SettingsTabId } from '@homeup/core';

const SETTINGS_TAB_ICONS: Record<SettingsTabId, IconComponent> = {
  you: CircleUser,
  house: House,
  tiles: Blocks,
  connected: Plug,
  about: Info,
};

export function SettingsTabBar({ active, onChange }: { active: SettingsTabId; onChange: (id: SettingsTabId) => void }) {
  const material = useThemeMaterial();
  const ink = usePopInk();
  const page = usePopPage();
  // Pop (Guy, Dec 5: the picked chip looked unlike its neighbours): every
  // tab is a sticker, the open one in the picked colour and pressed in.
  // The open tab sits pressed in; the others sink on press (PopPressable, Hearth 8.2).
  const popTab = (on: boolean) => ({
    ...stickerStyle(
      {
        fill: on ? page.tints.picked : page.look.panel,
        line: STICKER_TAB.line,
        ink,
        drop: on ? 'in' : 'm',
        dropColor: on ? ink : undefined,
        tone: 'glow',
        // In the style, not only the class: the press layers copy their corners from it.
        shape: STICKER_TAB.radius,
      },
      page.look
    ),
    transform: on ? [{ translateX: STICKER_TAB.picked[0] }, { translateY: STICKER_TAB.picked[1] }] : [],
  });
  return (
    <View accessibilityRole="tablist" className="flex-row gap-1">
      {SETTINGS_TABS.map((tab) => {
        const on = tab.id === active;
        const hue = settingsMenuHue(tab.id);
        // The open tab sits pressed in and has nothing to sink: a plain Pressable keeps its offset (Pop only; off Pop both are the same Pressable, so nothing remounts).
        const Tab = on && material.pop ? Pressable : PopPressable;
        return (
          <Tab
            key={tab.id}
            onPress={() => {
              if (on) return;
              haptics.select();
              onChange(tab.id);
            }}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: on }}
            className={cn(
              'min-h-[76px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border-[1.5px] px-0.5 py-2',
              !material.pop && (on ? 'bg-card' : 'border-transparent active:bg-card/60')
            )}
            style={
              material.pop
                ? popTab(on)
                : on
                  ? { borderColor: hueSwatch(hue, material.scheme).glyph, boxShadow: material.cardShadow }
                  : undefined
            }
          >
            <LeadingTile hue={hue} Icon={SETTINGS_TAB_ICONS[tab.id]} size="lg" />
            <Text
              numberOfLines={1}
              className={cn('text-xs font-semibold', on || material.pop ? 'text-foreground' : 'text-muted-foreground')}
              style={material.pop && on && page.look.dark ? { color: page.look.ink } : undefined}
            >
              {tab.label}
            </Text>
          </Tab>
        );
      })}
    </View>
  );
}

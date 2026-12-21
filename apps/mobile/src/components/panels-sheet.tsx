// The Panels sheet for a dashboard screen (core screen-panels.ts): each panel
// with a switch, and arrows to move it. A kept panel (a list of lines that
// count toward a total) moves but never turns off.
// Web twin: apps/web/src/components/panels-sheet.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { ArrowDown, ArrowUp } from '@homeup/ui/src/icons';
import { BottomSheet, BottomSheetScrollView, ListGroup, ListItem, ListItemContent, ListItemMeta, ListItemTitle, ListItemTrailing, Switch, Text } from '@homeup/ui';
import type { ScreenPanelsApi } from '@homeup/core';

export function PanelsSheet({ open, onOpenChange, panels }: { open: boolean; onOpenChange: (open: boolean) => void; panels: ScreenPanelsApi }) {
  const list = panels.arranged;
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} className="pb-4">
      <BottomSheetScrollView contentContainerClassName="gap-4 px-4 pb-6">
        <View>
          <Text className="font-heading text-lg font-semibold text-foreground">Panels</Text>
          <Text className="text-sm text-muted-foreground">Pick what this screen shows and in what order. Only you see your choice.</Text>
        </View>
        <ListGroup>
          {list.map((p, i) => (
            <ListItem key={p.id}>
              <ListItemContent className="self-center">
                <ListItemTitle>{p.label}</ListItemTitle>
                {p.keep ? (
                  <ListItemMeta>
                    <Text className="text-caption text-muted-foreground">Always shown</Text>
                  </ListItemMeta>
                ) : null}
              </ListItemContent>
              <ListItemTrailing className="flex-row items-center gap-1">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Move ${p.label} up`}
                  disabled={i === 0}
                  onPress={() => panels.move(p.id, -1)}
                  className={`size-9 items-center justify-center rounded-full ${i === 0 ? 'opacity-30' : ''}`}
                >
                  <ArrowUp size={16} className="text-foreground" />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Move ${p.label} down`}
                  disabled={i === list.length - 1}
                  onPress={() => panels.move(p.id, 1)}
                  className={`size-9 items-center justify-center rounded-full ${i === list.length - 1 ? 'opacity-30' : ''}`}
                >
                  <ArrowDown size={16} className="text-foreground" />
                </Pressable>
                <Switch checked={p.shown} disabled={p.keep} onChange={() => panels.toggle(p.id)} label={`Show ${p.label}`} />
              </ListItemTrailing>
            </ListItem>
          ))}
        </ListGroup>
        <Pressable accessibilityRole="button" onPress={panels.reset} className="px-1">
          <Text className="text-sm font-medium text-primary">Show all, in the usual order</Text>
        </Pressable>
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

// A sheet that lists what was changed for you, with an Undo on each row
// (HOUP-1133, HOUP-1196, Guy's pick tidy B of Dec 23 2026). The page passes the
// rows and what Undo does. Web twin: apps/web components/ui/undo-list-sheet.tsx.
import * as React from 'react';
import { View } from 'react-native';
import type { UndoListSheetProps, UndoRow } from '@homeup/core';
import * as haptics from '../lib/haptics';
import { usePopRowRule } from '../theme/sketch';
import { BottomSheet, withSheetPresence } from './bottom-sheet';
import { BottomSheetScrollView } from './bottom-sheet-scroll-view';
import { Button } from './button';

import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing } from './list-item';
import { Text } from './text';

function Row({ row, onUndo }: { row: UndoRow; onUndo: () => void }) {
  return (
    <ListItem className="items-center px-0">
      <ListItemLeading>{row.lead}</ListItemLeading>
      <ListItemContent className={row.undone ? 'opacity-50' : undefined}>
        <ListItemTitle numberOfLines={1}>{row.title}</ListItemTitle>
        <ListItemMeta>
          <Text numberOfLines={1} className="text-caption text-muted-foreground">
            {row.meta}
          </Text>
        </ListItemMeta>
      </ListItemContent>
      <ListItemTrailing>
        <Button variant="outline" size="sm" disabled={row.undone} accessibilityLabel={`Undo ${row.title}`} onPress={onUndo}>
          {row.undone ? 'Undone' : 'Undo'}
        </Button>
      </ListItemTrailing>
    </ListItem>
  );
}

function UndoListSheetView({ open, title, rows, onUndo, onClose, more }: UndoListSheetProps) {
  const rule = usePopRowRule();
  return (
    <BottomSheet open={open} onOpenChange={(next) => !next && onClose()} className="max-h-[85%]">
      <View className="shrink px-4 pb-6">
        <Text accessibilityRole="header" className="pb-2 font-heading text-lg text-foreground">
          {title}
        </Text>
        <BottomSheetScrollView className="shrink">
          <ListGroup bordered={false} className="border-t border-border" style={rule}>
            {rows.map((row) => (
              <Row
                key={row.id}
                row={row}
                onUndo={() => {
                  haptics.select();
                  onUndo(row.id);
                }}
              />
            ))}
          </ListGroup>
        </BottomSheetScrollView>
        <View className="flex-row" style={{ gap: 10, marginTop: 12 }}>
          {more ? (
            <Button variant="outline" className="h-[42px] flex-1" onPress={more.run}>
              {more.label}
            </Button>
          ) : null}
          <Button className="h-[42px] flex-1" onPress={onClose}>
            Good
          </Button>
        </View>
      </View>
    </BottomSheet>
  );
}

/** Mounts only while open, so it costs its page nothing. */
export const UndoListSheet = withSheetPresence(UndoListSheetView);

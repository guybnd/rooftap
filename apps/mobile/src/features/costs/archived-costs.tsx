// The costs that ended, at the end of Costs, each with Bring back (HOUP-1148).
// Web twin: apps/web/src/app/costs/archived-costs.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { archivedCostRow, type CostItem } from '@homeup/core';
import { Button, ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing, Text } from '@homeup/ui';
import { CategoryChip } from './cost-card';

export function ArchivedCosts({ items, onOpen, onBringBack }: { items: CostItem[]; onOpen: (item: CostItem) => void; onBringBack: (item: CostItem) => void }) {
  if (!items.length) return null;
  return (
    <View className="gap-2">
      <Text className="px-1 text-micro-label uppercase text-muted-foreground">Archived</Text>
      <ListGroup>
        {items.map((item) => {
          const row = archivedCostRow(item);
          return (
            <ListItem key={item.id} accessibilityRole="button" onPress={() => onOpen(item)}>
              <ListItemLeading>
                <CategoryChip category={item.category} />
              </ListItemLeading>
              <ListItemContent className="self-center">
                <ListItemTitle>{item.name}</ListItemTitle>
                <ListItemMeta>
                  <Text className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                    {row.meta} · {row.amount}
                  </Text>
                </ListItemMeta>
              </ListItemContent>
              <ListItemTrailing>
                <Button size="sm" variant="outline" accessibilityLabel={`Bring back ${item.name}`} onPress={() => onBringBack(item)}>
                  <Text>Bring back</Text>
                </Button>
              </ListItemTrailing>
            </ListItem>
          );
        })}
      </ListGroup>
    </View>
  );
}

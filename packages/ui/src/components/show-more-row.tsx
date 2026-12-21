// The row under a cut list: "Show 12 more items" with a chevron (HOUP-1025).
// One row for every capped list on the phone (What's new history, Home's
// Upcoming); the label and the cut come from core capped-list.ts. Web twin:
// apps/web/src/components/ui/show-more-row.tsx.
import * as React from 'react';
import { ChevronDown } from '../icons';
import { ListGroup, ListItem, ListItemContent, ListItemTrailing } from './list-item';
import { Text } from './text';

/** `card`: the row stands alone under a list (Home), in its own pressable card; without it, it is the last row of a ListGroup. */
export function ShowMoreRow({ label, onPress, card = false }: { label: string; onPress: () => void; card?: boolean }) {
  const row = (
    // Centred: a lone caption in a row's min height sat at the top with empty card under it.
    <ListItem onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: false }} className="items-center">
      <ListItemContent>
        <Text className="text-caption text-muted-foreground">{label}</Text>
      </ListItemContent>
      <ListItemTrailing>
        <ChevronDown size={16} className="text-muted-foreground" />
      </ListItemTrailing>
    </ListItem>
  );
  return card ? <ListGroup pressable>{row}</ListGroup> : row;
}

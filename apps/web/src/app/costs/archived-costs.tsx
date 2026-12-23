'use client';

// The costs that ended, at the end of Costs, each with Bring back (HOUP-1148).
// Native twin: apps/mobile/src/features/costs/archived-costs.tsx.
import { archivedCostRow, type CostItem } from '@homeup/core';
import { Button } from '@/components/ui/button';
import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { CategoryGlyph } from './category-glyph';

export function ArchivedCosts({ items, onOpen, onBringBack }: { items: CostItem[]; onOpen: (item: CostItem) => void; onBringBack: (item: CostItem) => void }) {
  if (!items.length) return null;
  return (
    <section className="space-y-2" aria-label="Archived costs">
      <h2 className="px-1 text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Archived</h2>
      <ListGroup>
        {items.map((item) => {
          const row = archivedCostRow(item);
          return (
            <ListItem key={item.id} onClick={() => onOpen(item)}>
              <ListItemLeading>
                <CategoryGlyph category={item.category} />
              </ListItemLeading>
              <ListItemContent>
                <ListItemTitle>{item.name}</ListItemTitle>
                <ListItemMeta className="tabular-nums">
                  {row.meta} · {row.amount}
                </ListItemMeta>
              </ListItemContent>
              <ListItemTrailing>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Bring back ${item.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onBringBack(item);
                  }}
                >
                  Bring back
                </Button>
              </ListItemTrailing>
            </ListItem>
          );
        })}
      </ListGroup>
    </section>
  );
}

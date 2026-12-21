'use client';

// The Panels sheet for a dashboard screen (core screen-panels.ts): each panel
// with a switch, and arrows to move it. A kept panel (a list of lines that
// count toward a total) moves but never turns off.
// Native twin: apps/mobile/src/components/panels-sheet.tsx.
import { ArrowDown, ArrowUp } from "@/components/ui/icons";
import type { ScreenPanelsApi } from '@homeup/core';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { ListGroup, ListItem, ListItemContent, ListItemMeta, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

export function PanelsSheet({ open, onOpenChange, panels }: { open: boolean; onOpenChange: (open: boolean) => void; panels: ScreenPanelsApi }) {
  const list = panels.arranged;
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      overlayClassName="bg-black/40"
      className={cn(
        'max-h-[88vh] overflow-y-auto rounded-t-2xl border-t border-border bg-popover/95 text-popover-foreground shadow-2xl shadow-black/50 backdrop-blur-xl',
        'pb-[max(1rem,env(safe-area-inset-bottom))]',
        'sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border',
      )}
      handleClassName="sm:hidden"
    >
      <div className="space-y-4 px-4 pt-1 sm:pt-4">
        <div>
          <h2 className="font-heading text-lg font-semibold">Panels</h2>
          <p className="text-sm text-muted-foreground">Pick what this screen shows and in what order. Only you see your choice.</p>
        </div>
        <ListGroup>
          {list.map((p, i) => (
            <ListItem key={p.id}>
              <ListItemContent>
                <ListItemTitle>{p.label}</ListItemTitle>
                {p.keep && <ListItemMeta>Always shown</ListItemMeta>}
              </ListItemContent>
              <ListItemTrailing className="flex items-center gap-1">
                <button type="button" aria-label={`Move ${p.label} up`} disabled={i === 0} onClick={() => panels.move(p.id, -1)} className="inline-flex size-9 items-center justify-center rounded-full hover:bg-muted disabled:opacity-30">
                  <ArrowUp className="size-4" />
                </button>
                <button type="button" aria-label={`Move ${p.label} down`} disabled={i === list.length - 1} onClick={() => panels.move(p.id, 1)} className="inline-flex size-9 items-center justify-center rounded-full hover:bg-muted disabled:opacity-30">
                  <ArrowDown className="size-4" />
                </button>
                <Switch checked={p.shown} disabled={p.keep} onChange={() => panels.toggle(p.id)} label={`Show ${p.label}`} />
              </ListItemTrailing>
            </ListItem>
          ))}
        </ListGroup>
        <button type="button" onClick={panels.reset} className="px-1 text-sm font-medium text-primary hover:underline">
          Show all, in the usual order
        </button>
      </div>
    </BottomSheet>
  );
}

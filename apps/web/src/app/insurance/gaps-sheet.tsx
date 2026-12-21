'use client';

// Insurance: the covers a household might be missing (core coverGaps). Each
// one is a suggestion: Add opens the form for it, "Not for us" stores that
// and it never comes back. Covers skipped before can be brought back here.
// Native twin: apps/mobile/src/features/insurance/gaps-sheet.tsx.
import { Info } from "@/components/ui/icons";
import { INSURANCE_ADVICE_NOTE, type InsuranceApi, type InsuranceKind } from '@homeup/core';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { ListGroup, ListItem, ListItemContent, ListItemMeta, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { toastUndoAction } from '@/lib/undo-toast';
import { cn } from '@/lib/utils';

export function GapsSheet({
  open,
  onOpenChange,
  api,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: InsuranceApi;
  onAdd: (kind: InsuranceKind) => void;
}) {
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
          <h2 className="font-heading text-lg font-semibold">Covers you might be missing</h2>
          <p className="text-sm text-muted-foreground">Most homes weigh these up. Skip any that do not fit yours.</p>
        </div>
        {api.gaps.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing left to look at.</p>
        ) : (
          <ListGroup>
            {api.gaps.map((g) => (
              <ListItem key={g.id} className="items-start">
                <ListItemContent>
                  <ListItemTitle>{g.label}</ListItemTitle>
                  <ListItemMeta className="whitespace-normal">{g.note ? `${g.why}. ${g.note}.` : `${g.why}.`}</ListItemMeta>
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" className="rounded-full" onClick={() => onAdd(g.addKind)}>
                      Add it
                    </Button>
                    <Button size="sm" variant="secondary" className="rounded-full" onClick={() => toastUndoAction(`${g.label} skipped`, api.skip(g))}>
                      Not for us
                    </Button>
                  </div>
                </ListItemContent>
              </ListItem>
            ))}
          </ListGroup>
        )}
        {api.skipped.length > 0 && (
          <section className="space-y-2">
            <h3 className="px-1 text-sm font-medium text-muted-foreground">Skipped</h3>
            <ListGroup>
              {api.skipped.map((s) => (
                <ListItem key={s.id}>
                  <ListItemContent>
                    <ListItemTitle>{s.title}</ListItemTitle>
                  </ListItemContent>
                  <ListItemTrailing>
                    <Button size="sm" variant="ghost" onClick={() => api.unskip(s.id)}>
                      Bring back
                    </Button>
                  </ListItemTrailing>
                </ListItem>
              ))}
            </ListGroup>
          </section>
        )}
        <p className="flex gap-2 px-1 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span>{INSURANCE_ADVICE_NOTE}</span>
        </p>
      </div>
    </BottomSheet>
  );
}

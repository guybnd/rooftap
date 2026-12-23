'use client';

// Recipes v2 R5: the match step after a scan. "9 of 12 matched to Groceries"
// as the lede, then only what needs you: close names to confirm (Same / New),
// new items with an add-to-list switch, the matched ones collapsed into chips,
// and the household's staples, which never go on the list. "Same" and "New"
// apply at once and teach future scans (an alias row); the switches apply on
// the footer button, which then opens the review sheet.
// Native twin: apps/mobile/src/features/recipes/scan-match-sheet.tsx.

import { X } from "@/components/ui/icons";
import { ingredientMatchKey, scanFreshName, scanDotClass, scanStatusWord, useScanMatchSheet, type ScanMatchSheetProps } from '@homeup/core';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { HeroLede } from '@/components/ui/hero-lede';
import { Input } from '@/components/ui/input';
import { ListGroup, ListItem, ListItemContent, ListItemMeta, ListItemTitle, ListItemTitleText, ListItemTrailing } from '@/components/ui/list-item';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';


export function ScanMatchSheet({ open, ...props }: ScanMatchSheetProps) {
  const { canRemember, staplesShown, onDone } = props;
  const m = useScanMatchSheet(props);
  const { summary, counted } = m;

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onDone();
      }}
      overlayClassName="bg-black/40"
      className={cn(
        'rounded-t-2xl border-t border-border bg-popover/95 text-popover-foreground shadow-2xl shadow-black/50 backdrop-blur-xl',
        'pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        'sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border',
      )}
      handleClassName="sm:hidden"
    >
      {(contentRef) => (
        <>
          <div className="space-y-2 px-4 pb-3 pt-1 sm:pt-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Match to Groceries</p>
            <HeroLede
              value={<span className="tabular-nums">{summary.matched.length}</span>}
              label={<span className="tabular-nums">of {counted} matched to Groceries</span>}
              meter={counted > 0 ? { done: summary.matched.length, total: counted } : undefined}
              tone={summary.check.length === 0 ? 'success' : 'neutral'}
            />
          </div>

          <div ref={contentRef} className="max-h-[55vh] space-y-4 overflow-y-auto px-4 pb-2">
            {summary.check.length > 0 && (
              <Section label={`Check ${summary.check.length === 1 ? 'this one' : `these ${summary.check.length}`}`}>
                {summary.check.map((r) => (
                  <ListItem key={r.ingredient.id} className="items-center">
                    <ListItemContent>
                      <ListItemTitle>
                        <ListItemTitleText>{ingredientMatchKey(r.ingredient)}</ListItemTitleText>
                      </ListItemTitle>
                      <ListItemMeta>
                        is it your <span className="font-medium text-warning">{r.match.kind === 'check' ? r.match.item : ''}</span>?
                      </ListItemMeta>
                    </ListItemContent>
                    <ListItemTrailing className="gap-1.5">
                      <button
                        type="button"
                        onClick={() => m.sayNew(r.ingredient)}
                        className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        New
                      </button>
                      <button
                        type="button"
                        onClick={() => m.saySame(r)}
                        className="inline-flex h-9 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                      >
                        Same
                      </button>
                    </ListItemTrailing>
                  </ListItem>
                ))}
              </Section>
            )}

            {summary.fresh.length > 0 && (
              <Section label={`New to Groceries · ${summary.fresh.length}`}>
                {summary.fresh.map((r) => (
                  <ListItem key={r.ingredient.id} className="items-center">
                    <ListItemContent>
                      <ListItemTitle>
                        <ListItemTitleText>{scanFreshName(r)}</ListItemTitleText>
                      </ListItemTitle>
                      <ListItemMeta>
                        <span className="truncate">{r.ingredient.name}</span>
                      </ListItemMeta>
                    </ListItemContent>
                    <ListItemTrailing className="gap-2">
                      {canRemember && (
                        <button
                          type="button"
                          onClick={() => m.setStaple(scanFreshName(r), true)}
                          className="inline-flex h-9 items-center rounded-lg px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          Staple
                        </button>
                      )}
                      <Switch
                        checked={m.isAdding(r.ingredient.id)}
                        onChange={(on) => m.setAdding(r.ingredient.id, on)}
                        label={`Add ${scanFreshName(r)} to the list`}
                      />
                    </ListItemTrailing>
                  </ListItem>
                ))}
              </Section>
            )}

            {summary.matched.length > 0 && (
              <Section label={`Matched · ${summary.matched.length}`}>
                <div className="flex flex-wrap gap-1.5 p-3">
                  {m.matchedShown.map((r) => (
                    <span key={r.ingredient.id} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs font-medium text-foreground">
                      <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', scanDotClass(r))} />
                      {r.match.kind === 'matched' ? r.match.item : ''}
                      <span className="sr-only">{scanStatusWord(r)}</span>
                    </span>
                  ))}
                  {m.moreLabel && (
                    <button
                      type="button"
                      onClick={m.toggleMore}
                      className="relative inline-flex h-7 items-center rounded-full px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']"
                    >
                      {m.moreLabel}
                    </button>
                  )}
                </div>
              </Section>
            )}

            {(summary.staples.length > 0 || m.editStaples) && (
              <Section label={`Staples · ${summary.staples.length}`}>
                <div className="flex flex-wrap gap-1.5 p-3">
                  {summary.staples.map((r) => (
                    <span key={r.ingredient.id} className="inline-flex h-7 items-center rounded-full bg-muted px-2.5 text-xs font-medium text-muted-foreground">
                      {ingredientMatchKey(r.ingredient)}
                    </span>
                  ))}
                  {summary.staples.length === 0 && <span className="text-xs text-muted-foreground">None in this recipe</span>}
                </div>
              </Section>
            )}

            {m.editStaples && canRemember && (
              <Section label="Your staples">
                <div className="flex flex-wrap gap-1.5 p-3">
                  {staplesShown.map((name) => (
                    <span key={name} className="inline-flex h-7 items-center gap-1 rounded-full bg-muted pl-2.5 pr-1 text-xs font-medium text-foreground">
                      {name}
                      <button
                        type="button"
                        onClick={() => m.setStaple(name, false)}
                        aria-label={`${name} is not a staple`}
                        className="relative inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground after:absolute after:-inset-2.5 after:content-['']"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <form
                  className="px-3 pb-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    m.addStaple();
                  }}
                >
                  <Input value={m.newStaple} onChange={(e) => m.setNewStaple(e.target.value)} placeholder="Add a staple, like Rice" aria-label="Add a staple" maxLength={60} />
                </form>
              </Section>
            )}

            <p className="px-1 text-xs text-muted-foreground">
              Staples never go on the list.{canRemember ? ' Your answers teach future scans.' : ''}
              {canRemember && (
                <>
                  {' '}
                  <button type="button" onClick={m.toggleEditStaples} className="font-medium text-primary hover:text-primary/80">
                    {m.editStaples ? 'Done with staples' : 'Edit staples'}
                  </button>
                </>
              )}
            </p>
          </div>

          <div className="px-4 pt-2">
            <button
              type="button"
              onClick={m.finish}
              className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              {m.doneLabel}
            </button>
          </div>
        </>
      )}
    </BottomSheet>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <p className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{label}</p>
      <ListGroup role="list" aria-label={label}>
        {children}
      </ListGroup>
    </section>
  );
}


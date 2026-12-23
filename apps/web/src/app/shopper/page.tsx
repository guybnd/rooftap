'use client';

// HOUP-434: Shopper, the household's list of things to buy. The Hero counts
// what is at a good price now (H1); the segmented control sits on the list it
// filters (H5); each row carries its deal word and trend. Prices come from
// the server's sources into the synced offer and snapshot stores.
// Native twin: apps/mobile/src/app/(tabs)/shopper/index.tsx.
import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Archive, Plus, ShoppingBag, Sparkles } from "@/components/ui/icons";
import { readScoutPrefill, SHOPPER_TABS, useShopperPage } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { shopperApi } from '@/lib/shopper-api';
import { PageHead } from '@/components/ui/page-head';
import { ModuleSettingsButton } from '@/components/module-settings-sheet';
import { ListItem, ListItemContent, ListItemMeta, ListItemTitle } from '@/components/ui/list-item';
import { navLinkClickHandler } from '@/lib/view-transitions';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { EmptyState } from '@/components/ui/empty-state';
import { OfflineNote } from '@/components/ui/offline-note';
import { WantRow } from './want-row';
import { WantFormSheet } from './want-form-sheet';
import { ScoutBriefSheet } from './scout-brief-sheet';
import { ScoutRunRow } from './scout-run-row';
import { useWideLayout } from '@/lib/desktop-layout';
import { WideList } from '@/components/wide-list';
import { cn } from '@/lib/utils';
import { FirstSteps } from '@/components/first-steps';
import { SkeletonPage } from "@/components/ui/skeleton";

export default function ShopperPage() {
  const { group, currentUserId, isOnline, loading: cacheLoading } = useDataCache();
  const page = useShopperPage({ groupId: group?.id, currentUserId, isOnline, api: shopperApi, exitMs: 0 });
  const { rows, tab, currency, scout, addSheet } = page;
  const router = useRouter();
  // A Home Setup item's "Find with Scout" lands here as ?scout=…&upto=…: hand
  // the brief over, then drop the params so a reload or Back does not open it
  // again.
  const openScoutWith = scout.openWith;
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const found = readScoutPrefill({ scout: params.get('scout'), upto: params.get('upto') });
    if (!found) return;
    openScoutWith(found);
    router.replace('/shopper');
  }, [router, openScoutWith]);
  const wide = useWideLayout();
  const openAdd = () => addSheet.show(true);

  if (cacheLoading || !page.ready) return <SkeletonPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;

  return (
    <div className={cn('mx-auto space-y-4 p-4 md:p-6 pb-24', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
      <PageHead
        layout="inline"
        {...page.hero}
        actions={
          <>
            <ModuleSettingsButton moduleId="shopper" />
            {scout.on && (
              <button
                type="button"
                onClick={scout.open}
                disabled={!isOnline}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-muted px-3.5 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-40"
              >
                <Sparkles className="h-4 w-4" />
                Scout
              </button>
            )}
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/80"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </>
        }
      />
      <OfflineNote about="prices" />

      {(scout.recent.length > 0 || scout.archived) && (
        <div className="space-y-1.5">
          <p className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Scout</p>
          <WideList>
            {scout.recent.map((run) => (
              <ScoutRunRow key={run.id} run={run} onChanged={scout.refresh} />
            ))}
            {scout.archived && (
              <ListItem asChild>
                <Link href="/shopper/scout/archived" onClick={navLinkClickHandler('descend', router, '/shopper/scout/archived')}>
                  <span className="flex size-9 items-center justify-center rounded-[11px] bg-muted">
                    <Archive className="size-[18px]" />
                  </span>
                  <ListItemContent>
                    <ListItemTitle>Archived</ListItemTitle>
                    <ListItemMeta>
                      <span>{scout.archived}</span>
                    </ListItemMeta>
                  </ListItemContent>
                </Link>
              </ListItem>
            )}
          </WideList>
        </div>
      )}

      {page.empty ? (
        <EmptyState
          icon={ShoppingBag}
          title="Nothing on the list yet"
          description="Add something you want to buy. Rooftap watches the price and tells you when it's a good deal."
        >
          <FirstSteps moduleId="shopper" add={{ label: 'Add something', onClick: openAdd }} />
        </EmptyState>
      ) : (
        <div className="space-y-3">
          <div className={cn(wide && 'max-w-xl')}>
            <SegmentedControl ariaLabel="Show" value={tab} onChange={page.setTab} options={SHOPPER_TABS} />
          </div>
          {rows.length === 0 ? (
            <p className="px-1 py-8 text-center text-sm text-muted-foreground">{page.nothingHere}</p>
          ) : (
            <WideList>
              {rows.map((row) => (
                <WantRow
                  key={row.want.id}
                  row={row}
                  currency={currency}
                  onSetBought={(bought) => page.setBought(row.want, bought)}
                  onDelete={() => void page.remove(row.want)}
                />
              ))}
            </WideList>
          )}
        </div>
      )}

      {scout.sheet.value && <ScoutBriefSheet isOpen currency={currency} prefill={scout.sheet.value.prefill} onClose={() => scout.sheet.hide()} />}
      {addSheet.value && <WantFormSheet isOpen groupId={group.id} currency={currency} onClose={() => addSheet.hide()} onSave={page.save} />}
    </div>
  );
}

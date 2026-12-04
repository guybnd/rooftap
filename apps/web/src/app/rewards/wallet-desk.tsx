'use client';

// Rewards as a wallet inventory (Guy's pick 2026-12-04, option A): two
// headline numbers, each card as an item with its stat lines under the face,
// and the best card for each kind of shop. The maths is core
// rewards-dashboard.ts. Phone twin: apps/mobile/src/features/rewards/wallet-desk.tsx.
import type { MouseEvent } from 'react';
import { endsInLabel, perkAtStore, type BestForShop, type RewardsKpis, type WalletItemStats } from '@homeup/core';
import { StatTile } from '@/components/ui/stat-tile';
import { cn } from '@/lib/utils';
import { CardFace, MiniFace } from './card-face';

export function RewardsKpiStrip({ kpis, className }: { kpis: RewardsKpis; className?: string }) {
  const { livePerks, endingPerks, next } = kpis;
  return (
    <div className={cn('grid grid-cols-2 gap-2.5', className)}>
      <StatTile
        label="Live perks"
        value={String(livePerks)}
        caption={endingPerks ? <span className="text-warning">{endingPerks} ending this month</span> : livePerks ? 'none ending soon' : 'add one on a card'}
      />
      <StatTile label="Runs out next" value={next ? next.name : 'Nothing soon'} caption={next ? `${next.what === 'card' ? 'card' : 'perk'}, ${endsInLabel(next.days)}` : 'in the next 30 days'} />
    </div>
  );
}

/** A wallet card as an item: the face you know from the till, then its stats. */
export function WalletItem({
  color,
  title,
  holder,
  detail,
  stats,
  onClick,
  onContextMenu,
}: {
  color: string;
  title: string;
  holder: string;
  detail?: string;
  stats: WalletItemStats;
  onClick: () => void;
  onContextMenu?: (e: MouseEvent) => void;
}) {
  const lines: [string, string][] = [
    ['Best perk', stats.best ? perkAtStore(stats.best.title, stats.best.where) : 'none yet'],
    ['Perks', stats.livePerks ? `${stats.livePerks} live` : 'none'],
    ['Shops', stats.shops.length ? stats.shops.slice(0, 3).join(', ') + (stats.shops.length > 3 ? ` +${stats.shops.length - 3}` : '') : 'no kinds set'],
  ];
  return (
    <div className="min-w-0 overflow-hidden rounded-[20px] bg-card shadow-[var(--card-shadow)]" onContextMenu={onContextMenu}>
      <CardFace color={color} title={title} holder={holder} detail={detail} onClick={onClick} />
      <button type="button" onClick={onClick} className="block w-full px-4 pb-3 pt-2 text-left hover:bg-muted/40">
        {lines.map(([label, value]) => (
          <span key={label} className="flex items-baseline justify-between gap-3 py-0.5">
            <span className="text-xs text-muted-foreground">{label}</span>
            <span className="min-w-0 truncate text-right text-xs font-medium text-foreground">{value}</span>
          </span>
        ))}
        {stats.perkEndsInDays != null && (
          <span className="mt-1 inline-block rounded-md bg-warning/15 px-1.5 text-[11px] font-semibold text-warning">a perk {endsInLabel(stats.perkEndsInDays)}</span>
        )}
      </button>
    </div>
  );
}

/** For each kind of shop, the card to use and why; kinds with no card last. */
export function BestCardPanel({
  rows,
  colorOf,
  onOpen,
  className,
}: {
  rows: BestForShop[];
  colorOf: (row: BestForShop) => string;
  onOpen: (row: BestForShop) => void;
  className?: string;
}) {
  return (
    <section className={cn('min-w-0 space-y-1.5', className)}>
      <p className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Best card for each shop</p>
      <div className="overflow-hidden rounded-2xl bg-card shadow-[var(--card-shadow)]">
        {rows.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">Set a kind of shop on a card&apos;s stores to see this.</p>}
        {rows.map((r, i) => (
          <button
            key={r.shop}
            type="button"
            onClick={() => onOpen(r)}
            className={cn('flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/40', i > 0 && 'border-t border-border')}
          >
            <span className="w-24 shrink-0 truncate text-sm text-muted-foreground">{r.shop}</span>
            {r.scheme ? (
              <>
                <MiniFace color={colorOf(r)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{r.scheme.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{r.perk ? perkAtStore(r.perk.title, r.store) : r.store}</span>
                </span>
              </>
            ) : (
              <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">No card yet</span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

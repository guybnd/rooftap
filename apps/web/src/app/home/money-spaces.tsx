'use client';

// Hearth v2: the Budget and Bills Spaces. Home is one dashboard, so these
// sit in Spaces with Groceries whether or not their shortcut is on. Tapping
// a shortcut filters Home down to its Space, shown `expanded` (every bar and
// row, not just the first few). The native twins are apps/mobile
// features/home/money-spaces.tsx.
//
// Budget is the Costs hero in small (Guy, 2026-10-24): what is paid so far
// out of the goal, with the same status lines (core goalStatus: under goal so
// far, then where the month is heading), and the Costs glance card (Latest
// with recent spending, and Worth a look). Expanded adds the category bars
// from core home-lens.ts. Category hues key those bars only (a chart series,
// as on the Costs page); bill rows lead with a neutral glyph chip (H2).

import { useRouter } from 'next/navigation';
import { Plus, Receipt, Wallet } from "@/components/ui/icons";
import { CATEGORY_COLOR, billsSpace, useBudgetSpace, type CostItem, type Group } from '@homeup/core';
import { ProgressBar } from '@/components/ui/progress-bar';
import { CostModal } from '@/app/costs/cost-modal';
import { CategoryGlyph } from '@/app/costs/category-glyph';
import { CostsGlanceCard } from '@/app/costs/costs-glance';
import { GoalStatusLines } from '@/app/costs/goal-status';
import { useDataCache } from '@/lib/data-cache';
import { HubTile, TileHeader, stopNav } from './hub-shared';

export function BudgetSpace({
  group,
  currentUserId,
  costItems,
  budgetCents,
  expanded,
  now,
}: {
  group: Group;
  currentUserId: string | null;
  costItems: CostItem[];
  budgetCents: number | null;
  expanded: boolean;
  now: Date;
}) {
  const router = useRouter();
  const { userSettings } = useDataCache();
  const { figure, meter, askForGoal, status, discountNote, bars, glance, addCost, sheet } = useBudgetSpace({
    group,
    currentUserId,
    costItems,
    budgetCents,
    expanded,
    now,
    settings: userSettings,
    openCosts: () => router.push('/costs'),
    exitMs: 0,
  });

  return (
    <HubTile href="/costs" ariaLabel="Budget" sectionId="costs">
      <TileHeader sectionId="costs" Icon={Wallet} title="Budget" />
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          {figure ? (
            <p className="tabular-nums">
              <span className="font-heading text-2xl font-bold tracking-tight text-foreground">{figure.paid}</span>{' '}
              <span className="text-xs text-muted-foreground">{figure.of}</span>
            </p>
          ) : (
            <span className="block h-8 w-36 animate-pulse rounded-md bg-muted" aria-label="Reading your bank payments" />
          )}
          {meter && <ProgressBar {...meter} className="h-[3px]" />}
          {askForGoal && <p className="text-xs text-muted-foreground">Set a monthly budget in Costs to track spend against it.</p>}
          <GoalStatusLines lines={status} />
          {discountNote && <p className="text-xs text-warning">{discountNote}</p>}
        </div>
        {bars.length > 0 && (
          <ul className="flex flex-col gap-3" aria-label="By category">
            {bars.map((c) => (
              <li key={c.key} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate text-foreground">{c.label}</span>
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">{c.amount}</span>
                </div>
                <ProgressBar
                  value={c.value}
                  total={c.total}
                  fillClassName={c.key === 'rest' ? 'bg-foreground/45' : CATEGORY_COLOR[c.key].fill}
                  className="h-[3px]"
                />
              </li>
            ))}
          </ul>
        )}
        <div className="-mx-4 cursor-auto" {...stopNav} onKeyDown={(e) => e.stopPropagation()}>
          <CostsGlanceCard {...glance} />
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            addCost();
          }}
          className="inline-flex min-h-9 w-fit items-center gap-1.5 rounded-full bg-muted px-3.5 text-xs font-medium text-foreground hover:bg-muted/70"
        >
          <Plus className="h-3.5 w-3.5" /> Add cost
        </button>
      </div>
      <div {...stopNav}>
        <CostModal key={sheet.key} isOpen={sheet.open} groupId={group.id} onClose={sheet.close} onSave={sheet.onSave} />
      </div>
    </HubTile>
  );
}

export function BillsSpace({ costItems, expanded, now }: { costItems: CostItem[]; expanded: boolean; now: Date }) {
  const { empty, due, rows, hidden } = billsSpace(costItems, expanded, now);

  return (
    <HubTile href="/costs" ariaLabel="Bills" sectionId="costs">
      <TileHeader
        sectionId="costs"
        Icon={Receipt}
        title="Bills"
        right={<span className="text-xs text-muted-foreground">Next 30 days</span>}
      />
      {empty ? (
        <p className="text-sm text-muted-foreground">No bills due in the next 30 days.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {due && (
            <p className="tabular-nums">
              <span className="font-heading text-2xl font-bold tracking-tight text-foreground">{due.total}</span>{' '}
              <span className="text-xs text-muted-foreground">{due.across}</span>
            </p>
          )}
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((row) => (
              <li key={row.key} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                {row.category && <CategoryGlyph category={row.category} />}
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-medium text-foreground">{row.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    <span className={row.warn ? 'text-warning' : undefined}>{row.when}</span>
                    {row.provider && <> · {row.provider}</>}
                  </span>
                </div>
                {row.amount && <span className="shrink-0 font-mono text-sm tabular-nums text-foreground">{row.amount}</span>}
              </li>
            ))}
          </ul>
          {hidden > 0 && <p className="text-xs text-muted-foreground tabular-nums">+{hidden} more</p>}
        </div>
      )}
    </HubTile>
  );
}

'use client';

import { useState } from 'react';
import { type CostsPage, CostCategoriesProvider, UpOverviewProvider, useCostsPage, useModules } from '@homeup/core';
import { CommentLink } from '@/components/comment-link';
import { FocusFlash } from '@/components/focus-flash';
import { useModuleSettingsSheet } from '@/components/module-settings-sheet';
import { ArrowLeft, X } from '@/components/ui/icons';
import { LeadingTile } from '@/components/ui/leading-tile';
import { SkeletonPage } from '@/components/ui/skeleton';
import { useDataCache } from '@/lib/data-cache';
import { useWideLayout } from '@/lib/desktop-layout';
import { sectionIconFor } from '@/lib/section-icons';
import { upBankApi } from '@/lib/up-bank-client';
import { cn } from '@/lib/utils';
import { CostModal } from './cost-modal';
import { CostsOverview } from './costs-overview';
import { MoneyView } from './money-view';

// Costs (Guy's redesign, Oct 22): the page is CostsOverview, one month at a
// time. What it holds and does is core useCostsPage, shared with the phone:
// the cost lines, the goal, the suggestions of other sections, the cost sheet
// and "All payments" (the raw bank list, behind the ⋯ menu).

export default function CostsPage() {
  const { group, memberProfiles, currentUserId, userSettings, loading } = useDataCache();
  const modules = useModules();
  // A link to one cost line (?focus=<id>, the Assistant's rows) opens its category.
  const [focusId, setFocusId] = useState<string | null>(null);
  const upBank = modules.server('connectors.up-bank');
  const wide = useWideLayout();
  const settings = useModuleSettingsSheet('costs');
  const page = useCostsPage({ group, currentUserId, memberProfiles, userSettings, loading, exitMs: 0 });

  if (!page.ready) return <SkeletonPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;
  const { items, nameOf, payments, sheet } = page;

  return (
    <UpOverviewProvider api={upBankApi} enabled={upBank} linking={modules.server('connectors.up-bank-links')} sharing={modules.server('connectors.up-bank-sharing')}>
      <CostCategoriesProvider items={items}>
        <FocusFlash onFocus={setFocusId} />
        <CommentLink kind="cost" items={items} />
        <div className={cn('mx-auto space-y-5 p-4 pb-24 md:p-6', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-5xl')}>
          {payments.open ? (
            <>
              <button
                type="button"
                onClick={payments.hide}
                className="flex h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-foreground hover:bg-muted"
              >
                <ArrowLeft className="h-4 w-4" />
                Costs
              </button>
              <MoneyView items={items} currentUserId={currentUserId} nameOf={nameOf} onOpenItem={page.openItem} onSetAmount={page.setAmount} />
            </>
          ) : (
            <CostsOverview
              page={page}
              focusId={focusId}
              onOpenSettings={settings.available ? settings : null}
              onOpenPayments={upBank ? payments.show : null}
              footer={page.suggestions.length > 0 ? <Suggestions page={page} /> : null}
              wide={wide}
            />
          )}

          {settings.sheet}

          <CostModal
            key={sheet.key}
            isOpen={sheet.open}
            item={sheet.item}
            groupId={group.id}
            defaultCategory={sheet.category}
            onClose={sheet.close}
            onSave={sheet.save}
            onDelete={sheet.remove}
            onArchive={sheet.archive}
          />
        </div>
      </CostCategoriesProvider>
    </UpOverviewProvider>
  );
}

/**
 * From your other sections: rent and the setup total. Hearth v2 (H2/H4): a
 * neutral card. Each line leads with the tile of the section it comes from,
 * and its action is a neutral button (the page's one primary action stays "Add cost").
 */
function Suggestions({ page }: { page: CostsPage }) {
  return (
    <div className="rounded-3xl border border-border/60 bg-card px-4 py-3 shadow-[var(--card-shadow)]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground">From your other sections</h2>
        <button
          onClick={page.dismissSuggestions}
          className="-mr-2 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="divide-y divide-border/60">
        {page.suggestions.map((s) => (
          <div key={s.id} className="flex items-center gap-3 py-2">
            <LeadingTile sectionId={s.sectionId} Icon={sectionIconFor(s.sectionId)} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-foreground">{s.label}</div>
              <div className="text-xs tabular-nums text-muted-foreground">{s.detail}</div>
            </div>
            <button
              onClick={s.add}
              className="flex h-9 flex-shrink-0 items-center rounded-xl border border-border bg-muted px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            >
              {s.addLabel}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

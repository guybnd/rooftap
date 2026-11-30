'use client';

// Insurance ("Renewals first", Guy's pick 2026-11-29): the Hero is the days
// to the next renewal (H1); the Now card under it is that renewal with its
// two answers, Check prices and Renew; then a year of premiums by month, the
// other policies by renewal date, and one row for the covers the household
// might be missing. What the screen shows and changes comes from core
// (packages/core/src/modules/insurance/), so this file only binds it.
// Native twin: apps/mobile/src/app/(tabs)/insurance/index.tsx.
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronRight, CircleAlert, Plus, Shield } from 'lucide-react';
import {
  policyMeta,
  policyRowMenu,
  premiumShort,
  useInsurance,
  useModules,
  type InsuranceApi,
  type InsuranceKind,
  type InsurancePolicy,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { HeroLede } from '@/components/ui/hero-lede';
import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { LeadingTile } from '@/components/ui/leading-tile';
import { NowCard } from '@/components/ui/now-card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { OfflineHint } from '@/components/offline-hint';
import { useRowContextMenu } from '@/components/ui/row-context-menu';
import { toastUndoAction } from '@/lib/undo-toast';
import { useWideLayout } from '@/lib/desktop-layout';
import { cn } from '@/lib/utils';
import { KIND_ICON } from './kind-icon';
import { PolicyFormSheet } from './policy-form-sheet';
import { RenewalSheet } from './renewal-sheet';
import { GapsSheet } from './gaps-sheet';
import { YearRibbon } from './year-ribbon';

type Editing = { policy: InsurancePolicy | null; kind?: InsuranceKind } | null;

// useSearchParams needs a Suspense boundary for the static build.
export default function InsurancePage() {
  return (
    <Suspense fallback={null}>
      <InsuranceScreen />
    </Suspense>
  );
}

function InsuranceScreen() {
  const { group, currentUserId, isOnline, loading } = useDataCache();
  const api = useInsurance(group?.id, currentUserId, group?.region);
  const modules = useModules();
  const costs = modules.feature('insurance.costs');
  const reminders = modules.feature('insurance.reminders');
  const wide = useWideLayout();
  const params = useSearchParams();
  const [editing, setEditing] = useState<Editing>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [gapsOpen, setGapsOpen] = useState(false);

  // A search hit opens its policy.
  const linked = params.get('policy');
  const linkedPolicy = api.byId(linked);
  useEffect(() => {
    if (linkedPolicy) setEditing({ policy: linkedPolicy });
  }, [linkedPolicy]);

  if (loading || (!api.loaded && api.rows.length === 0)) return <div className="p-6 text-muted-foreground">Loading…</div>;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;

  const { lede, card } = api;
  const checking = api.byId(checkingId);
  const addNew = (kind?: InsuranceKind) => setEditing({ policy: null, kind });
  // Cancelled policies stay as history, under the list.
  const history =
    api.history.length > 0 ? (
      <section aria-label="Cancelled policies" className="space-y-2">
        <h2 className="px-1 text-sm font-medium text-muted-foreground">Cancelled</h2>
        <ListGroup>
          {api.history.map((p) => (
            <PolicyRow key={p.id} policy={p} api={api} region={group.region} onEdit={() => setEditing({ policy: p })} onCheck={() => setCheckingId(p.id)} />
          ))}
        </ListGroup>
      </section>
    ) : null;

  return (
    <div className={cn('mx-auto space-y-4 p-4 md:p-6 pb-24', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
      <HeroLede
        layout="inline"
        value={lede.value}
        label={lede.label}
        caption={lede.caption}
        tone={lede.passed ? 'warning' : 'neutral'}
        trailing={
          <>
            {!isOnline && <OfflineHint />}
            <button
              type="button"
              onClick={() => addNew()}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/80"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </>
        }
      />

      {api.policies.length === 0 ? (
        <>
          <EmptyState
            icon={Shield}
            title="No policies yet"
            description="Add each policy once: Rooftap reminds you before it renews and puts the premium in Costs."
            action={{ label: 'Add a policy', onClick: () => addNew(), icon: <Plus className="h-4 w-4" /> }}
          />
          <GapsRow api={api} onOpen={() => setGapsOpen(true)} />
          {history}
        </>
      ) : (
        <div className={cn(wide && 'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-6', 'space-y-4 lg:space-y-0')}>
          <div className="space-y-4">
            {card && (
              <NowCard
                key={card.policy.id}
                sectionId="insurance"
                Icon={KIND_ICON[card.policy.kind]}
                eyebrow={card.passed ? 'Renewal date passed' : 'Up next'}
                eyebrowTone={card.passed ? 'warning' : 'muted'}
                title={card.title}
                meta={card.detail}
                onOpen={() => setEditing({ policy: card.policy })}
                footer={
                  <div className="flex gap-2">
                    <Button className="h-10 flex-1 rounded-full" onClick={() => setCheckingId(card.policy.id)}>
                      Check prices
                    </Button>
                    <Button variant="secondary" className="h-10 flex-1 rounded-full" onClick={() => api.renew(card.policy)}>
                      {card.renewLabel}
                    </Button>
                  </div>
                }
              />
            )}
            {api.yearTotals.length > 0 && <YearRibbon api={api} />}
          </div>

          <div className="space-y-4">
            {api.rest.length > 0 && (
              <ListGroup>
                {api.rest.map((p) => (
                  <PolicyRow key={p.id} policy={p} api={api} region={group.region} onEdit={() => setEditing({ policy: p })} onCheck={() => setCheckingId(p.id)} />
                ))}
              </ListGroup>
            )}
            <GapsRow api={api} onOpen={() => setGapsOpen(true)} />
            {history}
          </div>
        </div>
      )}

      {editing && (
        <PolicyFormSheet
          key={editing.policy?.id ?? `new-${editing.kind ?? ''}`}
          isOpen
          onClose={() => setEditing(null)}
          policy={editing.policy}
          kind={editing.kind}
          api={api}
          groupId={group.id}
          currentUserId={currentUserId}
          costs={costs}
          reminders={reminders}
          region={group.region}
        />
      )}
      {checking && <RenewalSheet open onOpenChange={(o) => !o && setCheckingId(null)} policy={checking} api={api} region={group.region} />}
      <GapsSheet
        open={gapsOpen}
        onOpenChange={setGapsOpen}
        api={api}
        onAdd={(kind) => {
          setGapsOpen(false);
          addNew(kind);
        }}
      />
    </div>
  );
}

function PolicyRow({ policy, api, region, onEdit, onCheck }: { policy: InsurancePolicy; api: InsuranceApi; region?: string | null; onEdit: () => void; onCheck: () => void }) {
  const remove = () => toastUndoAction(`Removed ${policy.title}`, api.remove(policy.id));
  const rowMenu = useRowContextMenu(() =>
    policyRowMenu(policy, api.home, {
      onEdit,
      onCheckPrices: onCheck,
      onRenew: () => api.renew(policy),
      onSetStatus: api.extended ? (status) => api.setStatus(policy.id, status) : undefined,
      onDelete: remove,
    }),
  );
  const meta = policyMeta(policy, undefined, region ?? undefined);
  const amount = premiumShort(policy, api.home);
  const Icon = KIND_ICON[policy.kind];
  return (
    <ListItem asChild className="cursor-pointer">
      <button type="button" onClick={onEdit} onContextMenu={rowMenu.onContextMenu}>
        <ListItemLeading>
          <LeadingTile sectionId="insurance" Icon={Icon} size="md" />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle>{policy.title}</ListItemTitle>
          {meta && <ListItemMeta>{meta}</ListItemMeta>}
        </ListItemContent>
        {amount && <ListItemTrailing className="tabular-nums text-sm text-muted-foreground">{amount}</ListItemTrailing>}
        {rowMenu.menu}
      </button>
    </ListItem>
  );
}

function GapsRow({ api, onOpen }: { api: InsuranceApi; onOpen: () => void }) {
  if (!api.gapsRow) return null;
  return (
    <ListGroup>
      <ListItem asChild className="cursor-pointer">
        <button type="button" onClick={onOpen} aria-label={`${api.gapsRow.title}: ${api.gapsRow.meta}`}>
          <ListItemLeading>
            <LeadingTile sectionId="insurance" Icon={CircleAlert} size="md" />
          </ListItemLeading>
          <ListItemContent>
            <ListItemTitle>{api.gapsRow.title}</ListItemTitle>
            <ListItemMeta>{api.gapsRow.meta}</ListItemMeta>
          </ListItemContent>
          <ListItemTrailing>
            <ChevronRight className="size-4 text-muted-foreground" />
          </ListItemTrailing>
        </button>
      </ListItem>
    </ListGroup>
  );
}


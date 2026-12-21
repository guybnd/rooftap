'use client';

// Insurance (Guy's pick 2026-12-04, "Analyst desk" with the cover map): the
// Hero is a year on cover (H1); under it five headline numbers, the Now card
// when a renewal is within 60 days, the 12-month timeline, what leaves the
// account each month, the cover map with its gaps, where the money goes, and
// every policy in a table (rows on a narrow screen). What the screen shows
// and changes comes from core (packages/core/src/modules/insurance/), so this
// file only binds it.
// Native twin: apps/mobile/src/app/(tabs)/insurance/index.tsx.
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronRight, CircleAlert, LayoutDashboard, Plus, Shield } from "@/components/ui/icons";
import {
  INSURANCE_PANELS,
  coverMap,
  panelRows,
  policiesByRelevance,
  percentLabel,
  distinctFirstNames,
  policyMeta,
  policyRowMenu,
  premiumShort,
  renewalChange,
  useInsurance,
  useModules,
  useSaveUserSettings,
  useScreenPanels,
  type InsuranceApi,
  type InsuranceKind,
  type InsurancePolicy,
  pageReady,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { HeroLede } from '@/components/ui/hero-lede';
import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { LeadingTile } from '@/components/ui/leading-tile';
import { NowCard } from '@/components/ui/now-card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { OfflineHint } from '@/components/offline-hint';
import { PanelsSheet } from '@/components/panels-sheet';
import { createClient } from '@/lib/supabase/client';
import { useRowContextMenu } from '@/components/ui/row-context-menu';
import { toastUndoAction } from '@/lib/undo-toast';
import { useWideLayout } from '@/lib/desktop-layout';
import { cn } from '@/lib/utils';
import { KIND_ICON } from './kind-icon';
import { PolicyFormSheet } from './policy-form-sheet';
import { RenewalSheet } from './renewal-sheet';
import { PolicyCardSheet } from './policy-card-sheet';
import { GapsSheet } from './gaps-sheet';
import { memberLabel } from '../setup/member-label';
import { CoverMapCard, KpiStrip, OutgoingsCard, PolicyTable, SpendCard, TimelineCard } from './dashboard';
import { SkeletonPage } from "@/components/ui/skeleton";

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
  const { group, currentUserId, isOnline, loading, groupMembers, memberProfiles, userSettings, refresh } = useDataCache();
  const api = useInsurance(group?.id, currentUserId, group?.region);
  const modules = useModules();
  const costs = modules.feature('insurance.costs');
  const reminders = modules.feature('insurance.reminders');
  const wide = useWideLayout();
  const params = useSearchParams();
  const [editing, setEditing] = useState<Editing>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [gapsOpen, setGapsOpen] = useState(false);
  const [panelsOpen, setPanelsOpen] = useState(false);
  const canSavePanels = modules.server('screen-panels');
  const savePanels = useSaveUserSettings({ client: createClient, refresh });
  const panels = useScreenPanels('insurance', INSURANCE_PANELS, userSettings?.screen_panels, canSavePanels ? (next) => void savePanels({ screen_panels: next }) : null);

  const members = useMemo(() => distinctFirstNames(groupMembers.map((m) => ({ id: m.user_id, label: memberLabel(m.user_id, memberProfiles) }))), [groupMembers, memberProfiles]);
  const map = useMemo(() => coverMap(api.rows, members, group?.region), [api.rows, members, group?.region]);
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? 'Someone';
  // Tapping a policy opens it as an item card; swiping moves through the held policies, most relevant first.
  const ordered = useMemo(() => policiesByRelevance(api.rows, api.home), [api.rows, api.home]);
  const [cardAt, setCardAt] = useState<number | null>(null);
  const openCard = (p: InsurancePolicy) => {
    const i = ordered.findIndex((x) => x.id === p.id);
    if (i < 0) setEditing({ policy: p });
    else setCardAt(i);
  };

  // A search hit opens its policy, once per link.
  const linked = params.get('policy');
  const linkedPolicy = api.byId(linked);
  const [openedLink, setOpenedLink] = useState<string | null>(null);
  useEffect(() => {
    if (!linkedPolicy || openedLink === linkedPolicy.id) return;
    setOpenedLink(linkedPolicy.id);
    const i = ordered.findIndex((x) => x.id === linkedPolicy.id);
    if (i >= 0) setCardAt(i);
    else setEditing({ policy: linkedPolicy });
  }, [linkedPolicy, ordered, openedLink]);

  if (loading || !pageReady(api.loaded, api.rows)) return <SkeletonPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;

  const { costLede: lede, card } = api;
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

  const renderPanel = (id: string) => {
    switch (id) {
      case 'kpis':
        return <KpiStrip api={api} map={map} />;
      case 'timeline':
        return <TimelineCard api={api} onOpen={openCard} />;
      case 'outgoings':
        return <OutgoingsCard api={api} />;
      case 'map':
        return (
          <>
            <CoverMapCard map={map} onOpen={openCard} onAdd={(kind) => addNew(kind)} />
            <GapsRow api={api} onOpen={() => setGapsOpen(true)} />
          </>
        );
      case 'spend':
        return <SpendCard api={api} />;
      case 'policies':
        return wide ? (
          <PolicyTable api={api} region={group.region} nameOf={nameOf} onOpen={openCard} />
        ) : (
          <ListGroup>
            {api.rest.map((p) => (
              <PolicyRow key={p.id} policy={p} api={api} region={group.region} onOpen={() => openCard(p)} onEdit={() => setEditing({ policy: p })} onCheck={() => setCheckingId(p.id)} />
            ))}
          </ListGroup>
        );
      default:
        return null;
    }
  };

  return (
    <div className={cn('mx-auto space-y-4 p-4 md:p-6 pb-24', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
      <HeroLede
        layout={wide ? 'inline' : 'stacked'}
        value={lede.value}
        label={lede.label}
        caption={lede.caption}
        trailing={
          <>
            {!isOnline && <OfflineHint />}
            {api.policies.length > 0 && (
              <button
                type="button"
                onClick={() => setPanelsOpen(true)}
                aria-label="Choose panels"
                className="inline-flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <LayoutDashboard className="h-5 w-5" />
              </button>
            )}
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
        <div className="space-y-4">
          {card && (
            <NowCard
              key={card.policy.id}
              sectionId="insurance"
              Icon={KIND_ICON[card.policy.kind]}
              eyebrow={card.eyebrow}
              eyebrowTone={card.passed ? 'warning' : 'muted'}
              title={card.title}
              meta={card.detail}
              onOpen={() => openCard(card.policy)}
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
          {panelRows(panels.arranged).map((row) => (
            <div key={row.map((p) => p.id).join('+')} className={cn('space-y-4', wide && row.length === 2 && 'lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0')}>
              {row.map((p) => (
                <div key={p.id} className="space-y-4">
                  {renderPanel(p.id)}
                </div>
              ))}
            </div>
          ))}
          {history}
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
      {cardAt != null && (
        <PolicyCardSheet
          open
          onOpenChange={(o) => !o && setCardAt(null)}
          policies={ordered}
          index={Math.min(cardAt, ordered.length - 1)}
          onIndexChange={setCardAt}
          home={api.home}
          region={group.region}
          nameOf={nameOf}
          onEdit={(p) => {
            setCardAt(null);
            setEditing({ policy: p });
          }}
          onCheckPrices={(p) => {
            setCardAt(null);
            setCheckingId(p.id);
          }}
        />
      )}
      {checking && <RenewalSheet open onOpenChange={(o) => !o && setCheckingId(null)} policy={checking} api={api} region={group.region} />}
      <PanelsSheet open={panelsOpen} onOpenChange={setPanelsOpen} panels={panels} />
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

function PolicyRow({ policy, api, region, onOpen, onEdit, onCheck }: { policy: InsurancePolicy; api: InsuranceApi; region?: string | null; onOpen?: () => void; onEdit: () => void; onCheck: () => void }) {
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
  const change = renewalChange(policy, api.home);
  const Icon = KIND_ICON[policy.kind];
  return (
    <ListItem asChild className="cursor-pointer">
      <button type="button" onClick={onOpen ?? onEdit} onContextMenu={rowMenu.onContextMenu}>
        <ListItemLeading>
          <LeadingTile sectionId="insurance" Icon={Icon} size="md" />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle>{policy.title}</ListItemTitle>
          {meta && <ListItemMeta>{meta}</ListItemMeta>}
        </ListItemContent>
        {amount && (
          <ListItemTrailing className="flex flex-col items-end tabular-nums text-sm text-muted-foreground">
            <span>{amount}</span>
            {change && change.percent !== 0 && <span className={cn('text-xs font-medium', change.percent > 0 ? 'text-warning' : 'text-success')}>{percentLabel(change.percent)} at renewal</span>}
          </ListItemTrailing>
        )}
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


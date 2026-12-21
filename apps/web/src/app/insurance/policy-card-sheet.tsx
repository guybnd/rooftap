'use client';

// Insurance: a policy as an item card (Guy, 2026-12-04: "pressing one can
// show the card from C, swipe between them with more relevant ones up
// front"). Its price, stat lines and quotes as bars, with Check prices and
// Edit. Swipe, the arrows or the arrow keys move to the next policy; the
// order comes from core policiesByRelevance, so what needs a look comes first.
// Native twin: apps/mobile/src/features/insurance/policy-card-sheet.tsx.
import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Phone, X } from "@/components/ui/icons";
import { formatMoneyIn, insurancePolicies$, policyCard, countryName, useModules, useStoreHelpers, type InsurancePolicy } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { UpdatesRow } from '@/components/waiting/updates-row';
import { WaitingOnRow } from '@/components/waiting/waiting-on-row';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { LeadingTile } from '@/components/ui/leading-tile';
import { cn } from '@/lib/utils';
import { FilesRow } from '@/components/documents/files-row';
import { ContactRow } from '@/components/contacts/contact-row';
import { PropertyGroup } from '@/components/ui/item-sheet';
import { KIND_ICON } from './kind-icon';

export function PolicyCardSheet({
  open,
  onOpenChange,
  policies,
  index,
  onIndexChange,
  home,
  region,
  nameOf,
  onEdit,
  onCheckPrices,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Held policies, most relevant first. */
  policies: InsurancePolicy[];
  index: number;
  onIndexChange: (index: number) => void;
  home: string;
  region?: string | null;
  nameOf: (userId: string) => string;
  onEdit: (p: InsurancePolicy) => void;
  onCheckPrices: (p: InsurancePolicy) => void;
}) {
  const policy = policies[index];
  const modules = useModules();
  const contactsOn = modules.feature('contacts.insurance');
  const updatesOn = modules.server('household.waiting-on');
  const { currentUserId } = useDataCache();
  const { patchRow } = useStoreHelpers(insurancePolicies$(policy?.group_id), currentUserId);
  const count = policies.length;
  const go = (step: number) => {
    if (count > 1) onIndexChange((index + step + count) % count);
  };
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goRef.current(1);
      if (e.key === 'ArrowLeft') goRef.current(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const startX = useRef<number | null>(null);

  if (!policy) return null;
  const card = policyCard(policy, home, nameOf);
  const Icon = KIND_ICON[policy.kind];
  const abroad = policy.country && policy.country !== (region ?? '').toUpperCase() ? countryName(policy.country) : null;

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
      <div
        className="space-y-4 px-4 pt-1 sm:pt-4"
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse') startX.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (startX.current == null) return;
          const dx = e.clientX - startX.current;
          startX.current = null;
          if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
        }}
      >
        <div className="flex items-center gap-3">
          <LeadingTile sectionId="insurance" Icon={Icon} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-lg font-semibold leading-tight">{policy.title}</p>
            <p className="truncate text-sm text-muted-foreground">{[policy.provider, abroad].filter(Boolean).join(' · ') || ' '}</p>
          </div>
          {policy.status === 'to_check' && <span className="rounded-full bg-warning/15 px-2 text-xs font-medium text-warning">To check</span>}
          {policy.status === 'cancelling' && <span className="rounded-full bg-muted px-2 text-xs font-medium text-muted-foreground">Cancelling</span>}
          <button type="button" onClick={() => onOpenChange(false)} aria-label="Close" className="hidden size-8 shrink-0 items-center justify-center rounded-full hover:bg-muted sm:inline-flex">
            <X className="size-4" />
          </button>
        </div>

        {card.price && (
          <div>
            <p data-money="" className="font-heading text-hero-section tabular-nums leading-none">{card.price}</p>
            {card.priceCaption && <p className="mt-1 text-sm text-muted-foreground">{card.priceCaption}</p>}
          </div>
        )}

        {card.lines.length > 0 && (
          <dl className="divide-y divide-border border-y border-border text-sm">
            {card.lines.map((l) => (
              <div key={l.label} className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-muted-foreground">{l.label}</dt>
                <dd className={cn('text-right font-medium tabular-nums', l.tone === 'up' && 'text-warning', l.tone === 'down' && 'text-success')}>
                  {l.label === 'Claims' ? (
                    <a href={`tel:${l.value.replace(/\s/g, '')}`} className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
                      <Phone className="size-3.5" />
                      {l.value}
                    </a>
                  ) : (
                    l.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {card.quotes.length > 0 && (
          <section aria-label="Quotes" className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Quotes, a year</p>
            {card.quotes.map((q, i) => (
              <div key={`${q.provider}-${i}`} className="grid grid-cols-[6.5rem_1fr_5rem] items-center gap-2 text-xs">
                <span className="truncate">{q.current ? `${q.provider} (now)` : q.provider}</span>
                <span className="h-2 overflow-hidden rounded-full bg-muted">
                  <span className={cn('block h-full rounded-full', q.best ? 'bg-success' : q.current ? 'bg-foreground' : 'bg-foreground/40')} style={{ width: `${card.peakCents ? (q.yearlyCents / card.peakCents) * 100 : 0}%` }} />
                </span>
                <span className={cn('text-right font-semibold tabular-nums', q.best && 'text-success')}>{formatMoneyIn(q.yearlyCents, card.currency)}</span>
              </div>
            ))}
          </section>
        )}

        {/* Waiting on, Contact, Files and Updates in one group (picks 3 B and 5 A); Contact only while Contacts is on. */}
        <PropertyGroup key={policy.id}>
          <WaitingOnRow groupId={policy.group_id} kind="insurance_policy" item={policy} owner={policy.created_by} save={(patch) => patchRow(policy.id, patch)} />
          {contactsOn && <ContactRow groupId={policy.group_id} entityType="insurance_policy" entityId={policy.id} privateItem={policy.private} onNavigate={() => onOpenChange(false)} />}
          <FilesRow groupId={policy.group_id} entityType="insurance_policy" entityId={policy.id} privateItem={policy.private} />
          {updatesOn && <UpdatesRow kind="insurance_policy" entityId={policy.id} waitingSince={policy.waiting_since} privacy={{ private: policy.private, owner: policy.created_by }} />}
        </PropertyGroup>

        <div className="flex gap-2">
          <Button className="h-10 flex-1 rounded-full" onClick={() => onCheckPrices(policy)}>
            Check prices
          </Button>
          <Button variant="secondary" className="h-10 flex-1 rounded-full" onClick={() => onEdit(policy)}>
            <Pencil className="size-4" />
            Edit
          </Button>
        </div>

        {count > 1 && (
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => go(-1)} aria-label="Previous policy" className="inline-flex size-10 items-center justify-center rounded-full hover:bg-muted">
              <ChevronLeft className="size-5" />
            </button>
            <span className="text-xs tabular-nums text-muted-foreground">
              {index + 1} of {count}
            </span>
            <button type="button" onClick={() => go(1)} aria-label="Next policy" className="inline-flex size-10 items-center justify-center rounded-full hover:bg-muted">
              <ChevronRight className="size-5" />
            </button>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}

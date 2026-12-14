'use client';

// Places (HOUP-836, Guy's picks place A + rentlog A): one place's page, in
// the mock's order. The band (place name, Places, Edit); the Hero (rent a
// month, from the linked Costs line, in the household currency: Guy's pick
// on Dec 11) with this month's rent under it; the "We are paid for it / We
// pay for it" chips; Mortgage, Lease and Tenants, each read from a linked
// item; "Assigned to this place" (Policies, Files and contracts, Contacts,
// To-dos, Cost lines) with "+ Assign"; and the rent grid. The place keeps
// only its name, country and role (Guy's reuse rule). Every value comes from
// core usePlace.
// Phone twin: apps/mobile/src/components/places/place-sheet.tsx.
import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays, House, KeyRound, Landmark, ListChecks, Shield, UserRound } from 'lucide-react';
import { PLACE_ROLE_LABEL, placeChipFill, rentLastDay, rentDefaultDay, todayISO, usePlace, type AssignableItem, type Place, type PlaceRole, type RentCell, type RentStatus } from '@homeup/core';
import { createClient } from '@/lib/supabase/client';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/date-picker';
import { LeadingTile } from '@/components/ui/leading-tile';
import { ChoiceChips, PropertyGroup, PropertyIcon, PropertyRow } from '@/components/ui/item-sheet';
import { SearchablePicker } from '@/components/ui/searchable-picker';
import { FilesRow } from '@/components/documents/files-row';
import { ContactRow } from '@/components/contacts/contact-row';
import { AssignedRow } from '@/components/assets/assigned-row';
import { cn } from '@/lib/utils';
import { MonthGrid } from './month-grid';

// The mock's glyphs: a bank, a key, a person.
const FACT_ICON = { mortgage: Landmark, lease: KeyRound, tenants: UserRound } as const;
const ROLES = (['we_are_paid', 'we_pay'] as const).map((value) => ({ value, label: PLACE_ROLE_LABEL[value] }));
const RENT_CHOICES: { value: RentStatus | 'missing'; label: string }[] = [
  { value: 'in', label: 'In' },
  { value: 'late', label: 'Late' },
  { value: 'missing', label: 'Not in' },
];

export function PlaceSheet({
  open,
  onOpenChange,
  groupId,
  currentUserId,
  place,
  onEdit,
  onRole,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string | null | undefined;
  currentUserId: string | null | undefined;
  place: Place | null;
  onEdit: (p: Place) => void;
  onRole: (p: Place, role: PlaceRole) => void;
}) {
  const router = useRouter();
  const getClient = useCallback(() => createClient(), []);
  const api = usePlace({ groupId, currentUserId, placeId: place?.id, getClient });
  const [assigning, setAssigning] = useState(false);
  const [monthKey, setMonth] = useState<string | null>(null);
  if (!place || !api.view) return null;
  const v = api.view;
  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };
  const row = (type: 'insurance_policy' | 'household_task' | 'cost_item') => ({
    linked: api.lists[type].linked,
    candidates: api.lists[type].candidates,
    onOpen: (item: AssignableItem) => go(item.href),
    onAssign: (id: string) => api.assign(type, id),
    onRemove: (item: AssignableItem) => api.unassign(type, item.id),
  });
  const value = (id: string) => v.assigned.find((a) => a.id === id)?.value ?? 'None';
  // The picked month is read fresh from the grid, so its words follow each change.
  const month: RentCell | null = v.cells.find((c) => c.month === monthKey) ?? null;
  const rentRow = month ? api.rentRow(month.month) : null;

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      overlayClassName="bg-black/40"
      className={cn(
        'max-h-[88vh] overflow-y-auto rounded-t-3xl border-t border-border bg-popover text-popover-foreground shadow-xl',
        'pb-[max(1rem,env(safe-area-inset-bottom))]',
        'sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border',
      )}
      handleClassName="px-0 pt-2.5 pb-1 mb-0 bg-muted/50 sm:hidden"
    >
      {/* The band: which place, and Edit. */}
      <div className="flex items-center gap-3 border-b border-border bg-muted/50 px-4 pb-2 pt-1 sm:pt-3">
        <LeadingTile sectionId="places" Icon={House} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{place.name}</p>
          <p className="truncate text-xs text-muted-foreground">Places</p>
        </div>
        <Button type="button" variant="ghost" size="lg" onClick={() => onEdit(place)}>
          Edit
        </Button>
      </div>

      <div className="space-y-4 px-4 pt-3">
        <div className="px-1">
          <p className="font-heading text-[40px] leading-none tabular-nums text-foreground">{v.hero.value ?? 'No rent line'}</p>
          <p className="mt-1.5 text-[13px] text-muted-foreground">
            {v.hero.value ? `${v.hero.label} · ${v.heroLine}` : `Assign a Costs line as Rent · ${v.heroLine}`}
          </p>
        </div>

        <ChoiceChips<PlaceRole>
          sticker={placeChipFill('role')} options={ROLES} value={place.role} onChange={(r) => onRole(place, r)} ariaLabel="Money" />

        <PropertyGroup>
          {v.facts.map((f) => (
            <PropertyRow
              key={f.id}
              id={`fact-${f.id}`}
              leading={<PropertyIcon Icon={FACT_ICON[f.id]} />}
              label={f.label}
              value={f.value ?? (f.id === 'lease' ? 'Link a file with an end date' : f.id === 'tenants' ? 'Link a contact' : 'Assign a cost line')}
              valueSet={f.value != null}
            />
          ))}
        </PropertyGroup>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-1 pt-1">
            <h3 className="font-heading text-[13px] text-foreground">Assigned to this place</h3>
            {api.assignOptions.length > 0 && (
              <button type="button" onClick={() => setAssigning((a) => !a)} className="text-[12.5px] font-semibold text-foreground underline underline-offset-2 hover:text-primary">
                + Assign
              </button>
            )}
          </div>
          {assigning && (
            <SearchablePicker
              options={api.assignOptions}
              value={null}
              onChange={(key) => {
                api.assignKey(key);
                setAssigning(false);
              }}
              placeholder="Pick a policy, to-do or cost line"
              searchPlaceholder="Search"
              emptyText="Nothing to assign"
              ariaLabel="Assign to this place"
            />
          )}
          <PropertyGroup>
            {api.enabled.policies && <AssignedRow id="policies" sectionId="insurance" Icon={Shield} label="Policies" value={value('policies')} pickLabel="From Insurance" {...row('insurance_policy')} />}
            {api.enabled.files && <FilesRow groupId={groupId} entityType="place" entityId={place.id} label="Files and contracts" files={api.files} />}
            {api.enabled.contacts && <ContactRow groupId={groupId} entityType="place" entityId={place.id} label="Contacts" value={value('contacts')} onNavigate={() => onOpenChange(false)} />}
            {api.enabled.tasks && <AssignedRow id="todos" sectionId="household" Icon={ListChecks} label="To-dos" value={value('todos')} pickLabel="From To-dos" {...row('household_task')} />}
            {api.enabled.costs && (
              <AssignedRow
                id="costs"
                sectionId="costs"
                hue="lime"
                Icon={CalendarDays}
                label="Cost lines"
                value={value('costs')}
                pickLabel="From Costs"
                {...row('cost_item')}
                onRole={(item, role) => api.assign('cost_item', item.id, role)}
              />
            )}
          </PropertyGroup>
        </div>

        <div className="space-y-1.5 pb-2">
          <div className="flex items-center justify-between px-1 pt-1">
            <h3 className="font-heading text-[13px] text-foreground">{place.role === 'we_pay' ? 'Rent paid this year' : 'Rent this year'}</h3>
            <button
              type="button"
              onClick={() => setMonth(`${todayISO().slice(0, 7)}-01`)}
              className="text-[12.5px] font-semibold text-foreground underline underline-offset-2 hover:text-primary"
            >
              Log
            </button>
          </div>
          <div className="rounded-2xl border border-border bg-card px-3.5 py-3">
            <MonthGrid cells={v.cells} selected={month?.month} onPick={(c) => setMonth(monthKey === c.month ? null : c.month)} />
            {month && (
              <div className="mt-3 space-y-2 border-t border-border pt-3">
                <p className="text-sm font-medium text-foreground">{month.description}</p>
                <ChoiceChips<RentStatus | 'missing'>
                  sticker={placeChipFill(rentRow?.status ?? 'missing')}
                  options={RENT_CHOICES}
                  value={rentRow?.status ?? 'missing'}
                  onChange={(s) => {
                    if (s === 'missing') api.clearRent(month.month);
                    else api.logRent(month.month, s, rentRow?.came_in_on ?? rentDefaultDay(month.month, todayISO()));
                  }}
                  ariaLabel={`Rent for ${month.label}`}
                />
                {rentRow && (
                  <DatePicker
                    label="Came in on"
                    value={rentRow.came_in_on ?? ''}
                    onChange={(d) => api.logRent(month.month, rentRow.status, d || null)}
                    min={month.month}
                    max={rentLastDay(month.month, rentRow.status, todayISO())}
                    chips={false}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}

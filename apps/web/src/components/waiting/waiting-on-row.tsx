'use client';

// Waiting on (HOUP-837, Guy's pick 3 B): the one Waiting on row on a to-do
// and a policy sheet. It says who the item waits on and for how long
// ("Mira, broker · 9 days"); open, it picks a contact or takes a typed name,
// and ends the wait. Hidden on a server without it. Data and rules come from
// core useWaitingOn. Phone twin: apps/mobile/src/components/waiting/waiting-on-row.tsx.
import { useState } from 'react';
import { Clock } from "@/components/ui/icons";
import { contactSub, useWaitingOn, type WaitingFields, type WaitingItem, type WaitingItemKind } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { LeadingTile } from '@/components/ui/leading-tile';
import { PropertyRow } from '@/components/ui/item-sheet';
import { SearchablePicker } from '@/components/ui/searchable-picker';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export function WaitingOnRow({
  groupId,
  kind,
  item,
  owner,
  save,
}: {
  groupId: string | null | undefined;
  kind: WaitingItemKind;
  item: WaitingItem | null | undefined;
  owner: string | null | undefined;
  save: (patch: Required<WaitingFields>) => void;
}) {
  const { currentUserId } = useDataCache();
  const w = useWaitingOn({ groupId, currentUserId, kind, item, owner, save });
  const [name, setName] = useState('');
  if (!w.enabled) return null;

  const typed = () => {
    if (!name.trim()) return;
    w.waitOnName(name);
    setName('');
  };

  return (
    <PropertyRow
      id="waiting"
      leading={<LeadingTile hue="sun" Icon={Clock} size="sm" />}
      label="Waiting on"
      value={w.rowValue ?? 'No one'}
      valueSet={w.waiting}
    >
      <div className="space-y-2">
        {w.contactsOn && w.candidates.length > 0 && (
          <SearchablePicker
            options={w.candidates.map((x) => ({ value: x.id, primary: x.name, secondary: contactSub(x) ?? undefined }))}
            value={item?.waiting_on_contact_id ?? null}
            onChange={(id) => w.waitOnContact(id)}
            placeholder="From Contacts"
            searchPlaceholder="Search contacts"
            emptyText="No contacts yet"
            ariaLabel="Choose who it waits on"
          />
        )}
        <div className="flex items-center gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                typed();
              }
            }}
            placeholder={w.contactsOn ? 'Or type a name' : 'Type a name'}
            aria-label="Who it waits on"
            maxLength={120}
          />
          {name.trim() && (
            <Button type="button" size="sm" onClick={typed}>
              Set
            </Button>
          )}
        </div>
        {w.waiting && (
          <Button type="button" variant="ghost" size="sm" onClick={w.clear}>
            Not waiting any more
          </Button>
        )}
      </div>
    </PropertyRow>
  );
}

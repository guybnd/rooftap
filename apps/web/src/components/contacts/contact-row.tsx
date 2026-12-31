'use client';

// Contacts (HOUP-839, Guy's pick 5 A): the one Contact row on an item sheet
// (a to-do, a policy). It says who to call ("Mira Levi, broker"); open, it
// lists the linked contacts (tap one for its page, call, or take it off),
// "From Contacts" and "New contact" (name, role and phone right here). Hidden
// while the item isn't saved or the feature is off. Data and rules come from
// core useEntityContacts.
// Phone twin: apps/mobile/src/components/contacts/contact-row.tsx.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Contact as ContactIcon, MapPin, Phone, Plus, X } from "@/components/ui/icons";
import {
  CONTACT_LINK_FEATURE,
  contactRowValue,
  contactSub,
  telHref,
  useEntityContacts,
  useModules,
  type ContactEntityType,
  CONTACT_ITEM_WORD,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { LeadingTile } from '@/components/ui/leading-tile';
import { PropertyGroup, PropertyIcon, PropertyRow } from '@/components/ui/item-sheet';
import { SearchablePicker } from '@/components/ui/searchable-picker';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export function ContactRow({
  groupId,
  entityType,
  entityId,
  standalone,
  label = 'Contact',
  value,
  privateItem,
  onNavigate,
  summary,
}: {
  groupId: string | null | undefined;
  entityType: ContactEntityType;
  entityId: string | null | undefined;
  /** Draw its own group, for a sheet that has no property rows. */
  standalone?: boolean;
  /** The row's label (a place says "Contacts"). */
  label?: string;
  /** The row's value, when the sheet words it itself (a place lists every contact). */
  value?: string;
  /** A "Just me" item: say that its contacts stay in the household's Contacts. */
  privateItem?: boolean;
  /** Closes the sheet this row sits in before a contact's page opens (a sheet stays on top of the next screen). */
  onNavigate?: () => void;
  /** The row says the contact itself with a call button, on a sheet of 'lg' rows (a check's clinic). `summary` is what it says with none. */
  summary?: string;
}) {
  const router = useRouter();
  const { currentUserId } = useDataCache();
  const modules = useModules();
  const enabled = modules.feature(CONTACT_LINK_FEATURE[entityType]);
  const c = useEntityContacts({ groupId, currentUserId, entityType, entityId, enabled });
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [phone, setPhone] = useState('');
  if (!c.enabled) return null;

  const add = () => {
    if (!c.addAndLink({ name, role, phone })) return;
    setAdding(false);
    setName('');
    setRole('');
    setPhone('');
  };

  const first = c.linked[0];
  const more = c.linked.length - 1;
  const call = first?.phone ? (
    <a href={telHref(first.phone)} className="grid size-9 place-items-center text-muted-foreground hover:text-primary" aria-label={`Call ${first.name}`} title={first.phone}>
      <Phone className="size-[18px]" />
    </a>
  ) : undefined;
  const row = (
    <PropertyRow
      id="contact"
      {...(summary
        ? {
            size: 'lg' as const,
            leading: <PropertyIcon Icon={MapPin} bare />,
            label: first ? `${first.name}${more > 0 ? ` and ${more} more` : ''}` : summary,
            sub: 'From Contacts',
            action: call,
          }
        : { leading: <LeadingTile sectionId="contacts" Icon={ContactIcon} size="sm" />, label, value: value ?? contactRowValue(c.linked) })}
      valueSet={c.linked.length > 0}
    >
      <div className="space-y-1.5">
        {c.linked.map((contact) => {
          const sub = contactSub(contact);
          return (
            <div key={contact.id} className="flex min-h-9 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onNavigate?.();
                  router.push(`/contacts?open=${contact.id}`);
                }}
                className="flex min-w-0 flex-1 flex-col text-left hover:text-primary"
                aria-label={`Open ${contact.name}`}
              >
                <span className="truncate text-sm font-medium">{contact.name}</span>
                {sub && <span className="truncate text-xs text-muted-foreground">{sub}</span>}
              </button>
              {contact.phone && (
                <a href={telHref(contact.phone)} className="shrink-0 p-1 text-muted-foreground hover:text-primary" aria-label={`Call ${contact.name}`} title={contact.phone}>
                  <Phone className="h-3.5 w-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => c.unlink(contact)}
                className="shrink-0 p-1 text-muted-foreground hover:text-destructive"
                aria-label={`Remove from this ${CONTACT_ITEM_WORD[entityType]}`}
                title={`Remove from this ${CONTACT_ITEM_WORD[entityType]}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
        {adding ? (
          <div className="space-y-2 rounded-xl border border-dashed border-border p-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Name" maxLength={200} autoFocus />
            <Input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Role, like Insurance broker" aria-label="Role" maxLength={100} />
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" aria-label="Phone" type="tel" inputMode="tel" maxLength={60} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={add} disabled={!name.trim()}>
                Add contact
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-border bg-card px-3 text-xs font-medium text-foreground hover:border-primary/45"
            >
              <Plus className="h-3.5 w-3.5" />
              New contact
            </button>
            {c.candidates.length > 0 && (
              <SearchablePicker
                options={c.candidates.map((x) => ({ value: x.id, primary: x.name, secondary: contactSub(x) ?? undefined }))}
                value={null}
                onChange={(id) => c.link(id)}
                placeholder="From Contacts"
                searchPlaceholder="Search contacts"
                emptyText="No contacts yet"
                ariaLabel="Choose a contact"
                className="flex-1"
              />
            )}
          </div>
        )}
        {privateItem && <p className="text-xs text-muted-foreground">Contacts stay in Contacts, where everyone in the household can see them unless they are Just me.</p>}
      </div>
    </PropertyRow>
  );
  return standalone ? <PropertyGroup>{row}</PropertyGroup> : row;
}

'use client';

// Contacts (HOUP-839, Guy's pick 5 A): one contact's page, as in the mock.
// The band (Contact, Contacts, Edit), the name as the Hero with its role and
// country under it, then Phone, Email and Office, then what it is linked to:
// policies, then to-dos with how long until they are due. Phone and Email
// call and write. Every value comes from core (contacts.ts).
// Phone twin: apps/mobile/src/components/contacts/contact-sheet.tsx.
import { HeartPulse, Car, Clock, Contact as ContactIcon, House, Mail, MapPin, Phone, Shield } from "@/components/ui/icons";
import { contactDetailRows, contactSub, type Contact, type ContactLinkedItem } from '@homeup/core';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { LeadingTile } from '@/components/ui/leading-tile';
import { PropertyGroup, PropertyIcon, PropertyRow } from '@/components/ui/item-sheet';
import { ListItem, ListItemContent, ListItemLeading, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { cn } from '@/lib/utils';

const DETAIL_ICON = { phone: Phone, email: Mail, office: MapPin } as const;

export function ContactSheet({
  open,
  onOpenChange,
  contact,
  linked,
  onEdit,
  onOpenItem,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact: Contact | null;
  linked: ContactLinkedItem[];
  onEdit: (c: Contact) => void;
  onOpenItem: (item: ContactLinkedItem) => void;
}) {
  if (!contact) return null;
  const sub = contactSub(contact);
  const details = contactDetailRows(contact);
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
      {/* The band: what this is, and Edit. */}
      <div className="flex items-center gap-3 border-b border-border bg-muted/50 px-4 pb-2 pt-1 sm:pt-3">
        <LeadingTile sectionId="contacts" Icon={ContactIcon} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">Contact</p>
          <p className="truncate text-xs text-muted-foreground">Contacts</p>
        </div>
        <Button type="button" variant="ghost" size="lg" onClick={() => onEdit(contact)}>
          Edit
        </Button>
      </div>

      <div className="space-y-4 px-4 pt-4">
        <div>
          <h2 className="font-heading text-[30px] leading-tight text-foreground">{contact.name}</h2>
          {sub && <p className="mt-0.5 text-sm text-muted-foreground">{sub}</p>}
        </div>

        {details.length > 0 && (
          <PropertyGroup>
            {details.map((d) => (
              <PropertyRow
                key={d.id}
                id={d.id}
                leading={<PropertyIcon Icon={DETAIL_ICON[d.id]} />}
                label={d.label}
                control={
                  d.href ? (
                    <a href={d.href} className="truncate text-sm font-medium text-foreground underline-offset-2 hover:text-primary hover:underline">
                      {d.value}
                    </a>
                  ) : (
                    <span className="truncate text-sm font-medium text-foreground">{d.value}</span>
                  )
                }
              />
            ))}
          </PropertyGroup>
        )}

        {linked.length > 0 && (
          <PropertyGroup label="Linked">
            {linked.map((item) => (
              <LinkedRow key={item.linkId} item={item} onOpen={() => onOpenItem(item)} />
            ))}
          </PropertyGroup>
        )}

        {contact.notes && <p className="whitespace-pre-line px-1 text-sm text-muted-foreground">{contact.notes}</p>}
      </div>
    </BottomSheet>
  );
}

/** A policy wears Insurance's tile; a to-do a sun clock tile, its days until due on the right. */
function LinkedRow({ item, onOpen }: { item: ContactLinkedItem; onOpen: () => void }) {
  return (
    <ListItem asChild className="min-h-[55px] cursor-pointer">
      <button type="button" onClick={onOpen} aria-label={`Open ${item.title}`}>
        <ListItemLeading className="mt-0">
          {item.glyph === 'house' ? (
            <LeadingTile sectionId="places" Icon={House} size="sm" />
          ) : item.glyph === 'car' ? (
            <LeadingTile sectionId="cars" Icon={Car} size="sm" />
          ) : item.glyph === 'heart' ? (
            <LeadingTile sectionId="health" Icon={HeartPulse} size="sm" />
          ) : item.glyph === 'shield' ? (
            <LeadingTile sectionId="insurance" Icon={Shield} size="sm" />
          ) : (
            <LeadingTile hue="sun" Icon={Clock} size="sm" />
          )}
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle>{item.title}</ListItemTitle>
        </ListItemContent>
        <ListItemTrailing className="mt-0">
          <span className="text-sm tabular-nums text-muted-foreground">{item.value}</span>
        </ListItemTrailing>
      </button>
    </ListItem>
  );
}

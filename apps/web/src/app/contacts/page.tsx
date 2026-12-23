'use client';

// Contacts (HOUP-839): brokers, agents and providers. The Hero is how many
// (H1); under it, the contacts as shared line items. A tap opens the
// contact's page (ContactSheet, Guy's pick 5 A), a right-click its row menu
// (Hearth §13.7). What the screen shows and changes comes from core
// (packages/core/src/modules/contacts/), so this file only binds it.
// Native twin: apps/mobile/src/app/(tabs)/contacts/index.tsx.
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LoadingPage } from "@/components/ui/page-loading";
import { Plus, Contact as ContactIcon, Lock } from "@/components/ui/icons";
import { contactMeta, contactRowMenu, contactsLede, useContacts, type Contact, pageReady } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { HeroLede } from '@/components/ui/hero-lede';
import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { LeadingTile } from '@/components/ui/leading-tile';
import { EmptyState } from '@/components/ui/empty-state';
import { OfflineHint } from '@/components/offline-hint';
import { useRowContextMenu } from '@/components/ui/row-context-menu';
import { toastUndoAction } from '@/lib/undo-toast';
import { useWideLayout } from '@/lib/desktop-layout';
import { cn } from '@/lib/utils';
import { ContactSheet } from '@/components/contacts/contact-sheet';
import { ContactFormSheet } from '@/components/contacts/contact-form-sheet';

// useSearchParams needs a Suspense boundary for the static build.
export default function ContactsPage() {
  return (
    <Suspense fallback={null}>
      <ContactsScreen />
    </Suspense>
  );
}

function ContactsScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { group, currentUserId, isOnline, loading } = useDataCache();
  const api = useContacts(group?.id, currentUserId);
  const wide = useWideLayout();
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ contact: Contact | null } | null>(null);

  // A deep link from search or a Contact row (/contacts?open=<id>) opens its contact, once per link.
  const linked = params.get('open');
  const [openedLink, setOpenedLink] = useState<string | null>(null);
  useEffect(() => {
    if (!linked || openedLink === linked) return;
    setOpenedLink(linked);
    setOpenId(linked);
  }, [linked, openedLink]);
  const close = () => {
    setOpenId(null);
    if (linked) {
      setOpenedLink(null);
      router.replace('/contacts');
    }
  };

  if (loading || !pageReady(api.loaded, api.items)) return <LoadingPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;

  const lede = contactsLede(api.items);
  const open = api.items.find((c) => c.id === openId) ?? null;
  const remove = (c: Contact) => toastUndoAction(`Deleted ${c.name}`, api.remove(c.id));

  return (
    <div className={cn('mx-auto space-y-4 p-4 md:p-6 pb-24', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
      <HeroLede
        layout="inline"
        value={lede.value}
        label={lede.label}
        caption={lede.caption}
        trailing={
          <>
            {!isOnline && <OfflineHint />}
            <button
              type="button"
              onClick={() => setForm({ contact: null })}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/80"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </>
        }
      />

      {api.items.length === 0 ? (
        <EmptyState
          icon={ContactIcon}
          title="No contacts yet"
          description="Add the broker, agent or provider you call, then link them from a policy or a to-do."
          action={{ label: 'Add a contact', onClick: () => setForm({ contact: null }), icon: <Plus className="h-4 w-4" /> }}
        />
      ) : (
        <ListGroup>
          {api.items.map((c) => (
            <ContactsRow key={c.id} contact={c} onOpen={() => setOpenId(c.id)} onEdit={() => setForm({ contact: c })} onDelete={() => remove(c)} />
          ))}
        </ListGroup>
      )}

      <ContactSheet
        open={!!open && !form}
        onOpenChange={(next) => !next && close()}
        contact={open}
        linked={open ? api.linkedItems(open.id) : []}
        onEdit={(c) => setForm({ contact: c })}
        onOpenItem={(item) => router.push(item.href)}
      />
      <ContactFormSheet
        isOpen={!!form}
        onClose={() => setForm(null)}
        contact={form?.contact ?? null}
        canKeepPrivate={!form?.contact || form.contact.created_by === currentUserId}
        onSave={(input) => {
          if (form?.contact) api.update(form.contact.id, input);
          else api.add(input);
        }}
        onDelete={
          form?.contact
            ? () => {
                const c = form.contact!;
                setForm(null);
                setOpenId(null);
                remove(c);
              }
            : undefined
        }
      />
    </div>
  );
}

function ContactsRow({ contact, onOpen, onEdit, onDelete }: { contact: Contact; onOpen: () => void; onEdit: () => void; onDelete: () => void }) {
  const rowMenu = useRowContextMenu(() => contactRowMenu(contact, { onOpen, onEdit, onDelete }));
  const meta = contactMeta(contact);
  return (
    <ListItem asChild className="cursor-pointer">
      <button type="button" onClick={onOpen} onContextMenu={rowMenu.onContextMenu}>
        <ListItemLeading>
          <LeadingTile sectionId="contacts" Icon={ContactIcon} size="sm" />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle>{contact.name}</ListItemTitle>
          {meta && <ListItemMeta>{meta}</ListItemMeta>}
        </ListItemContent>
        {contact.private && (
          <ListItemTrailing>
            <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-label="Just me" />
          </ListItemTrailing>
        )}
        {rowMenu.menu}
      </button>
    </ListItem>
  );
}

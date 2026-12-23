'use client';

// Contacts (HOUP-839): brokers, agents and providers, on the shared list page
// (RecordListPage). A tap opens the contact's page (ContactSheet, Guy's pick
// 5 A). What the page shows and changes comes from core
// (packages/core/src/modules/contacts/).
// Native twin: apps/mobile/src/app/(tabs)/contacts/index.tsx.
import { Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { CONTACTS_LIST, useContacts, useRecordList } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { RecordListPage } from '@/components/record-list-page';
import { ContactSheet } from '@/components/contacts/contact-sheet';
import { ContactFormSheet } from '@/components/contacts/contact-form-sheet';

// useSearchParams (in useOpenLink) needs a Suspense boundary for the static build.
export default function ContactsPage() {
  return (
    <Suspense fallback={null}>
      <ContactsScreen />
    </Suspense>
  );
}

function ContactsScreen() {
  const router = useRouter();
  const { group, currentUserId } = useDataCache();
  const contacts = useContacts(group?.id, currentUserId);
  const list = useRecordList(contacts);
  const { sheet, form } = list;
  return (
    <RecordListPage kind={CONTACTS_LIST} loaded={contacts.loaded} items={contacts.items} list={list}>
      <ContactSheet
        open={sheet.open}
        onOpenChange={(next) => !next && sheet.close()}
        contact={sheet.item}
        linked={sheet.item ? contacts.linkedItems(sheet.item.id) : []}
        onEdit={list.edit}
        onOpenItem={(item) => router.push(item.href)}
      />
      <ContactFormSheet
        isOpen={form.open}
        onClose={form.close}
        contact={form.item}
        canKeepPrivate={!form.item || form.item.created_by === currentUserId}
        onSave={form.save}
        onDelete={form.remove}
      />
    </RecordListPage>
  );
}

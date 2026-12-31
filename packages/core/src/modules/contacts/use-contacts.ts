'use client';

// Contacts module (HOUP-839): the household's contacts and their links, with
// the writes both apps' screens make. Screens call these and render; they
// hold no data logic.

import { useCallback, useMemo } from 'react';
import { cars$, contactLinks$, contacts$, healthChecks$, householdTasks$, insurancePolicies$, places$ } from '../../data/stores';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useRows } from '../../data/use-rows';
import { envRandomUUID } from '../../data/store-environment';
import { daysUntilISO } from '../../date-utils';
import { useModules } from '../../modules-store';
import { visibleTo } from '../../privacy';
import {
  contactFromInput,
  contactLinkedItems,
  contactsForEntity,
  findContactLink,
  sortContacts,
  type Contact,
  type ContactEntityType,
} from './contacts';

export type ContactInput = Parameters<typeof contactFromInput>[0];

/** The cross-module feature each kind of link needs (module-features.ts). */
export const CONTACT_LINK_FEATURE = {
  household_task: 'contacts.tasks',
  insurance_policy: 'contacts.insurance',
  place: 'contacts.places',
  car: 'contacts.cars',
  health_check: 'contacts.health',
} as const satisfies Record<ContactEntityType, string>;

/** Writes on the contacts store, shared by the list and the item rows. */
function useContactWrites(groupId: string | undefined, currentUserId: string | null | undefined) {
  const store$ = contacts$(groupId);
  const helpers = useStoreHelpers(store$, currentUserId);

  const add = useCallback(
    (input: ContactInput) => {
      const fields = contactFromInput(input);
      if (!groupId || !fields) return null;
      const id = envRandomUUID();
      helpers.writeRow({
        id,
        group_id: groupId,
        ...fields,
        created_by: currentUserId ?? null,
        created_at: '',
        updated_at: '',
        deleted: false,
      });
      return id;
    },
    [groupId, currentUserId, helpers],
  );

  const update = useCallback(
    (id: string, input: ContactInput) => {
      const fields = contactFromInput(input);
      if (fields) helpers.patchRow(id, fields);
    },
    [helpers],
  );

  /** Deletes the contact and returns its undo. Its links stay, so the undo brings them back. */
  const remove = useCallback(
    (id: string) => {
      helpers.softDeleteRow(id);
      return () => helpers.patchRow(id, { deleted: false });
    },
    [helpers],
  );

  return { add, update, remove };
}

/** Writes on the links store. */
function useLinkWrites(groupId: string | undefined, currentUserId: string | null | undefined) {
  const links$ = contactLinks$(groupId);
  const helpers = useStoreHelpers(links$, currentUserId);
  const allLinks = useRows(links$, undefined, { includeDeleted: true });

  const link = useCallback(
    (contactId: string, entityType: ContactEntityType, entityId: string) => {
      if (!groupId) return;
      const existing = findContactLink(allLinks, contactId, entityType, entityId, true);
      if (existing) {
        if (existing.deleted) helpers.patchRow(existing.id, { deleted: false });
        return;
      }
      helpers.writeRow({
        id: envRandomUUID(),
        group_id: groupId,
        contact_id: contactId,
        entity_type: entityType,
        entity_id: entityId,
        created_by: currentUserId ?? null,
        created_at: '',
        updated_at: '',
        deleted: false,
      });
    },
    [groupId, currentUserId, helpers, allLinks],
  );

  const unlink = useCallback(
    (contactId: string, entityType: ContactEntityType, entityId: string) => {
      for (const l of allLinks) {
        if (!l.deleted && l.contact_id === contactId && l.entity_type === entityType && l.entity_id === entityId) helpers.softDeleteRow(l.id);
      }
    },
    [helpers, allLinks],
  );

  return { link, unlink };
}

/** The visible contacts: RLS keeps another person's "Just me" contact off the device; this hides one cached before it went private. */
function useVisibleContacts(groupId: string | undefined, currentUserId: string | null | undefined) {
  const store$ = contacts$(groupId);
  useReconnectSync(store$);
  const loaded = useStoreLoaded(store$);
  const rows = useRows(store$, visibleTo('contacts', currentUserId));
  const contacts = useMemo(() => sortContacts(rows), [rows]);
  return { loaded, contacts };
}

/** `groupId` undefined opens the inert store (the module is off). */
export function useContacts(groupId: string | undefined, currentUserId: string | null | undefined) {
  const { loaded, contacts } = useVisibleContacts(groupId, currentUserId);
  const writes = useContactWrites(groupId, currentUserId);
  const modules = useModules();
  const tasksOn = modules.feature('contacts.tasks');
  const policiesOn = modules.feature('contacts.insurance');
  const placesOn = modules.feature('contacts.places');
  const carsOn = modules.feature('contacts.cars');
  const healthOn = modules.feature('contacts.health');

  const links$ = contactLinks$(groupId);
  useReconnectSync(links$);
  const links = useRows(links$);
  const tasks = useRows(householdTasks$(tasksOn ? groupId : undefined));
  const policies = useRows(insurancePolicies$(policiesOn ? groupId : undefined));
  const places = useRows(places$(placesOn ? groupId : undefined));
  const cars = useRows(cars$(carsOn ? groupId : undefined));
  const checks = useRows(healthChecks$(healthOn ? groupId : undefined), visibleTo('health_checks', currentUserId));

  /** A contact's "Linked" list (only the items this person can see). */
  const linkedItems = useCallback(
    (contactId: string) => contactLinkedItems(links, contactId, { tasks, policies, places, cars, checks }, daysUntilISO),
    [links, tasks, policies, places, cars, checks],
  );

  return { loaded, items: contacts, ...writes, linkedItems };
}

export type ContactsApi = ReturnType<typeof useContacts>;

/**
 * The Contact row on an item sheet (a to-do, a policy): the contacts linked to
 * it, the others to pick from, and link, unlink and "new contact". `enabled`
 * false (the feature is off, or the item isn't saved) opens the inert stores.
 */
export function useEntityContacts({
  groupId,
  currentUserId,
  entityType,
  entityId,
  enabled = true,
}: {
  groupId: string | null | undefined;
  currentUserId: string | null | undefined;
  entityType: ContactEntityType;
  entityId: string | null | undefined;
  enabled?: boolean;
}) {
  const on = enabled && !!entityId && !!groupId;
  const gid = on ? (groupId ?? undefined) : undefined;
  const { contacts } = useVisibleContacts(gid, currentUserId);
  const links$ = contactLinks$(gid);
  useReconnectSync(links$);
  const links = useRows(links$);
  const writes = useContactWrites(gid, currentUserId);
  const linkWrites = useLinkWrites(gid, currentUserId);

  const linked = useMemo(
    () => (entityId ? contactsForEntity(contacts, links, entityType, entityId) : []),
    [contacts, links, entityType, entityId],
  );
  const candidates = useMemo(() => {
    const ids = new Set(linked.map((c) => c.id));
    return contacts.filter((c) => !ids.has(c.id));
  }, [contacts, linked]);

  const link = useCallback((contactId: string) => entityId && linkWrites.link(contactId, entityType, entityId), [linkWrites, entityType, entityId]);
  const unlink = useCallback((contact: Contact) => entityId && linkWrites.unlink(contact.id, entityType, entityId), [linkWrites, entityType, entityId]);
  /** Adds a contact and links it here at once. */
  const addAndLink = useCallback(
    (input: ContactInput) => {
      const id = writes.add(input);
      if (id && entityId) linkWrites.link(id, entityType, entityId);
      return id;
    },
    [writes, linkWrites, entityType, entityId],
  );

  return { enabled: on, linked, candidates, link, unlink, addAndLink, update: writes.update };
}

export type EntityContactsApi = ReturnType<typeof useEntityContacts>;

'use client';

// Waiting on (HOUP-837): the state and writes behind the shared Waiting on
// row, on a to-do and on an insurance policy, phone and web. Screens render
// what this returns and pass `save`, the item's own write.

import { useCallback, useMemo } from 'react';
import { contacts$ } from './stores';
import { useReconnectSync } from './create-group-store';
import { useRows } from './use-rows';
import { useModules } from '../modules-store';
import { compareStrings } from '../sort';
import type { Contact } from '../modules/contacts/contacts';
import { visibleTo } from '../privacy';
import {
  CLEAR_WAITING,
  isWaiting,
  waitingDays,
  waitingDaysLabel,
  waitingPatch,
  waitingRowValue,
  waitingStickerLabel,
  waitingWho,
  type WaitingFields,
} from '../waiting-on';

export type WaitingItemKind = 'household_task' | 'insurance_policy';

/** The cross-module feature that lets the item wait on a contact. */
const CONTACT_FEATURE = { household_task: 'contacts.tasks', insurance_policy: 'contacts.insurance' } as const;

export interface WaitingItem extends WaitingFields {
  id: string;
  private?: boolean | null;
}

export function useWaitingOn({
  groupId,
  currentUserId,
  kind,
  item,
  owner,
  save,
}: {
  groupId: string | null | undefined;
  currentUserId: string | null | undefined;
  kind: WaitingItemKind;
  /** The to-do or policy; null while a new one is unsaved. */
  item: WaitingItem | null | undefined;
  /** The item's owner when it is "Just me" (a to-do's assigned_to, a policy's created_by). */
  owner: string | null | undefined;
  save: (patch: Required<WaitingFields>) => void;
}) {
  const modules = useModules();
  const enabled = modules.server('household.waiting-on') && !!item;
  const contactsOn = enabled && modules.feature(CONTACT_FEATURE[kind]);
  const store$ = contacts$(contactsOn ? (groupId ?? undefined) : undefined);
  useReconnectSync(store$);
  const visible = useRows(store$, visibleTo('contacts', currentUserId));

  /** A "Just me" contact only goes on its owner's private item (the database checks the same). */
  const candidates = useMemo(() => {
    const mineAndPrivate = !!item?.private && owner === currentUserId;
    return visible
      .filter((c: Contact) => !c.private || mineAndPrivate)
      .sort((a: Contact, b: Contact) => compareStrings(a.name, b.name));
  }, [visible, item?.private, owner, currentUserId]);

  const contact = useMemo(
    () => (item?.waiting_on_contact_id ? (visible.find((c: Contact) => c.id === item.waiting_on_contact_id) ?? null) : null),
    [visible, item?.waiting_on_contact_id],
  );

  const waiting = isWaiting(item);
  const now = new Date();

  const waitOnContact = useCallback((contactId: string) => item && save(waitingPatch(item, { contactId })), [item, save]);
  const waitOnName = useCallback((name: string) => item && name.trim() && save(waitingPatch(item, { name })), [item, save]);
  const clear = useCallback(() => save({ ...CLEAR_WAITING }), [save]);

  return {
    /** The server has Waiting on and the item is saved. */
    enabled,
    /** Contacts can be picked (the contacts module is on). */
    contactsOn,
    waiting,
    candidates,
    contact,
    who: item && waiting ? waitingWho(item, contact) : null,
    days: item?.waiting_since ? waitingDays(item.waiting_since, now) : null,
    daysLabel: item?.waiting_since ? waitingDaysLabel(waitingDays(item.waiting_since, now)) : null,
    /** "Mira, broker · 9 days", or null when not waiting. */
    rowValue: item ? waitingRowValue(item, contact, now) : null,
    /** "Waiting on Mira · 9 days", or null. */
    sticker: item ? waitingStickerLabel(item, contact, now) : null,
    waitOnContact,
    waitOnName,
    clear,
  };
}

export type WaitingOnApi = ReturnType<typeof useWaitingOn>;

/** The sticker label for a list row, from the visible contacts (one store read for the whole list). */
export function useWaitingStickers(groupId: string | null | undefined, currentUserId: string | null | undefined, kind: WaitingItemKind) {
  const modules = useModules();
  const on = modules.server('household.waiting-on');
  const contactsOn = on && modules.feature(CONTACT_FEATURE[kind]);
  const store$ = contacts$(contactsOn ? (groupId ?? undefined) : undefined);
  const visible = useRows(store$, visibleTo('contacts', currentUserId));
  const byId = useMemo(() => new Map(visible.map((c: Contact) => [c.id, c])), [visible]);
  return useCallback(
    (item: WaitingFields) => (on ? waitingStickerLabel(item, item.waiting_on_contact_id ? byId.get(item.waiting_on_contact_id) : null) : null),
    [on, byId],
  );
}

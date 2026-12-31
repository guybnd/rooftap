// Contacts (HOUP-839, Guy's pick 5 A): the one Contact row on an item sheet
// (a to-do, a policy). It says who to call ("Mira Levi, broker"); open, it
// lists the linked contacts (tap one for its page, call, or take it off),
// contacts to pick and "New contact" (name, role and phone right here, since
// a sheet can't open another sheet). Hidden while the item isn't saved or
// the feature is off. Data and rules come from core useEntityContacts.
// Web twin: apps/web/src/components/contacts/contact-row.tsx.
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Contact as ContactIcon, MapPin, Phone, Plus, X } from '@homeup/ui/src/icons';
import {
  CONTACT_LINK_FEATURE,
  contactPickerChoices,
  contactRowValue,
  contactSub,
  telHref,
  useEntityContacts,
  useModules,
  type ContactEntityType,
  CONTACT_ITEM_WORD,
} from '@homeup/core';
import { Button, ChoiceChips, Input, LeadingTile, PropertyGroup, PropertyIcon, PropertyRow, Text, haptics, memoRow } from '@homeup/ui';
import { useDataCache } from '@/lib/data-cache';

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const ContactRow = memoRow(ContactRowView);

function ContactRowView({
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
  const [adding, setAdding] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [name, setName] = React.useState('');
  const [role, setRole] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const choices = React.useMemo(() => contactPickerChoices(c.candidates, query), [c.candidates, query]);
  if (!c.enabled) return null;

  const add = () => {
    if (!c.addAndLink({ name, role, phone })) return;
    haptics.success();
    setAdding(false);
    setName('');
    setRole('');
    setPhone('');
  };

  const first = c.linked[0];
  const more = c.linked.length - 1;
  const call = first?.phone ? (
    <Pressable accessibilityRole="link" accessibilityLabel={`Call ${first.name}`} onPress={() => void Linking.openURL(telHref(first.phone!))} hitSlop={12}>
      <Phone size={18} className="text-muted-foreground" />
    </Pressable>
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
      <View className="gap-1.5">
        {c.linked.map((contact) => {
          const sub = contactSub(contact);
          return (
            <View key={contact.id} className="min-h-9 flex-row items-center gap-2">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open ${contact.name}`}
                onPress={() => {
                  onNavigate?.();
                  router.push(`/contacts?open=${contact.id}`);
                }}
                className="min-w-0 flex-1"
              >
                <Text numberOfLines={1} className="text-sm font-medium text-foreground">
                  {contact.name}
                </Text>
                {!!sub && (
                  <Text numberOfLines={1} className="text-xs text-muted-foreground">
                    {sub}
                  </Text>
                )}
              </Pressable>
              {!!contact.phone && (
                <Pressable accessibilityRole="link" accessibilityLabel={`Call ${contact.name}`} onPress={() => void Linking.openURL(telHref(contact.phone!))} hitSlop={8} className="p-1">
                  <Phone size={16} className="text-muted-foreground" />
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove from this ${CONTACT_ITEM_WORD[entityType]}`}
                onPress={() => {
                  haptics.remove();
                  c.unlink(contact);
                }}
                hitSlop={8}
                className="p-1"
              >
                <X size={16} className="text-muted-foreground" />
              </Pressable>
            </View>
          );
        })}
        {adding ? (
          <View className="gap-2 rounded-xl border border-dashed border-border p-2">
            <Input value={name} onChangeText={setName} placeholder="Name" accessibilityLabel="Name" maxLength={200} autoFocus />
            <Input value={role} onChangeText={setRole} placeholder="Role, like Insurance broker" accessibilityLabel="Role" maxLength={100} />
            <Input value={phone} onChangeText={setPhone} placeholder="Phone" accessibilityLabel="Phone" keyboardType="phone-pad" maxLength={60} />
            <View className="flex-row justify-end gap-2">
              <Button variant="ghost" size="sm" onPress={() => setAdding(false)}>
                <Text className="text-sm font-medium text-foreground">Cancel</Text>
              </Button>
              <Button size="sm" onPress={add} disabled={!name.trim()}>
                <Text className="text-sm font-medium text-primary-foreground">Add contact</Text>
              </Button>
            </View>
          </View>
        ) : (
          <>
            {c.candidates.length > 0 && (
              <View className="gap-2">
                <ChoiceChips options={choices.map((x) => ({ value: x.id, label: x.name }))} value={null} onChange={(id) => c.link(id)} accessibilityLabel="From Contacts" />
                {c.candidates.length > 6 && <Input value={query} onChangeText={setQuery} placeholder="Search contacts" accessibilityLabel="Search contacts" />}
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => setAdding(true)}
              className="h-9 flex-row items-center gap-1.5 self-start rounded-full border border-dashed border-border bg-card px-3"
            >
              <Plus size={14} className="text-foreground" />
              <Text className="text-xs font-medium text-foreground">New contact</Text>
            </Pressable>
          </>
        )}
        {privateItem && <Text className="text-xs text-muted-foreground">Contacts stay in Contacts, where everyone in the household can see them unless they are Just me.</Text>}
      </View>
    </PropertyRow>
  );
  return standalone ? <PropertyGroup>{row}</PropertyGroup> : row;
}

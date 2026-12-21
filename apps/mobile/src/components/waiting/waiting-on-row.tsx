// Waiting on (HOUP-837, Guy's pick 3 B): the one Waiting on row on a to-do
// and a policy sheet. It says who the item waits on and for how long
// ("Mira, broker · 9 days"); open, it picks a contact or takes a typed name,
// and ends the wait. Hidden on a server without it. Data and rules come from
// core useWaitingOn. Web twin: apps/web/src/components/waiting/waiting-on-row.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { Clock } from '@homeup/ui/src/icons';
import { contactPickerChoices, useWaitingOn, type WaitingFields, type WaitingItem, type WaitingItemKind } from '@homeup/core';
import { Button, ChoiceChips, Input, LeadingTile, PropertyRow, Text, haptics, memoRow } from '@homeup/ui';
import { useDataCache } from '@/lib/data-cache';

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const WaitingOnRow = memoRow(WaitingOnRowView);

function WaitingOnRowView({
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
  const [name, setName] = React.useState('');
  const [query, setQuery] = React.useState('');
  const choices = React.useMemo(() => contactPickerChoices(w.candidates, query), [w.candidates, query]);
  if (!w.enabled) return null;

  const typed = () => {
    if (!name.trim()) return;
    w.waitOnName(name);
    haptics.select();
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
      <View className="gap-2">
        {w.contactsOn && w.candidates.length > 0 && (
          <>
            <ChoiceChips
              options={choices.map((x) => ({ value: x.id, label: x.name }))}
              value={item?.waiting_on_contact_id ?? null}
              onChange={(id) => {
                haptics.select();
                w.waitOnContact(id);
              }}
              accessibilityLabel="From Contacts"
            />
            {w.candidates.length > 6 && <Input value={query} onChangeText={setQuery} placeholder="Search contacts" accessibilityLabel="Search contacts" />}
          </>
        )}
        <View className="flex-row items-center gap-2">
          <Input
            value={name}
            onChangeText={setName}
            onSubmitEditing={typed}
            returnKeyType="done"
            placeholder={w.contactsOn ? 'Or type a name' : 'Type a name'}
            accessibilityLabel="Who it waits on"
            maxLength={120}
            className="flex-1"
          />
          {/* Shown once a name is typed: a disabled Set read as an empty ring in Pop. */}
          {!!name.trim() && (
            <Button size="sm" onPress={typed}>
              <Text className="text-sm font-medium text-primary-foreground">Set</Text>
            </Button>
          )}
        </View>
        {w.waiting && (
          <Button variant="ghost" size="sm" onPress={w.clear} className="self-start">
            <Text className="text-sm font-medium text-foreground">Not waiting any more</Text>
          </Button>
        )}
      </View>
    </PropertyRow>
  );
}

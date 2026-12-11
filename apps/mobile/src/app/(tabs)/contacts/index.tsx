// Contacts (HOUP-839): brokers, agents and providers. The Hero is how many
// (H1); under it, the contacts as shared line items. A tap opens the
// contact's page (ContactSheet, Guy's pick 5 A), a long press its row menu
// (Hearth §13.7). What the screen shows and changes comes from core
// (packages/core/src/modules/contacts/), so this file only binds it.
// Web twin: apps/web/src/app/contacts/page.tsx.
import * as React from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Contact as ContactIcon, Lock, Plus, WifiOff } from 'lucide-react-native';
import {
  Button,
  EmptyState,
  HeroLede,
  LeadingTile,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  ScreenBackground,
  Text,
  toast,
  useRowMenuSheet,
} from '@homeup/ui';
import { contactMeta, contactRowMenu, contactsLede, useContacts, type Contact } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { ContactSheet } from '@/components/contacts/contact-sheet';
import { ContactFormSheet } from '@/components/contacts/contact-form-sheet';

export default function ContactsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { group, currentUserId, isOnline, loading } = useDataCache();
  const api = useContacts(group?.id, currentUserId);
  const rowMenu = useRowMenuSheet();
  const openParam = useLocalSearchParams<{ open?: string }>().open;
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<{ contact: Contact | null } | null>(null);

  // A deep link from search or a Contact row: /contacts?open=<id>.
  React.useEffect(() => {
    const id = Array.isArray(openParam) ? openParam[0] : openParam;
    if (id) setOpenId(id);
  }, [openParam]);
  // Closing clears the link, so the same contact's link opens it again next time.
  const close = () => {
    setOpenId(null);
    if (openParam) router.setParams({ open: undefined });
  };

  if (loading || (!api.loaded && api.items.length === 0)) {
    return (
      <ScreenBackground className="items-center justify-center">
        <ActivityIndicator />
      </ScreenBackground>
    );
  }
  if (!group) return <NoGroupScreen />;

  const lede = contactsLede(api.items);
  const open = api.items.find((c) => c.id === openId) ?? null;
  const usedCountries = api.items.map((c) => c.country);
  const remove = (c: Contact) => {
    const undo = api.remove(c.id);
    toast.message(`Deleted ${c.name}`, { duration: 4000, action: { label: 'Undo', onPress: undo } });
  };
  const openMenu = (c: Contact) =>
    rowMenu.open(contactRowMenu(c, { onOpen: () => setOpenId(c.id), onEdit: () => setForm({ contact: c }), onDelete: () => remove(c) }));

  return (
    <ScreenBackground>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 16, paddingBottom: 32, gap: 16 }}
      >
        <View className="flex-row items-center justify-between gap-3">
          <Text numberOfLines={1} className="shrink text-micro-label uppercase text-muted-foreground">
            Contacts
          </Text>
          <View className="shrink-0 flex-row items-center gap-1.5">
            {!isOnline && (
              <View className="flex-row items-center gap-1 pr-0.5">
                <WifiOff size={12} className="shrink-0 text-muted-foreground" />
                <Text className="text-xs text-muted-foreground">Offline</Text>
              </View>
            )}
            <Button size="sm" onPress={() => setForm({ contact: null })}>
              <Plus size={14} className="text-primary-foreground" />
              <Text className="text-sm font-medium text-primary-foreground">Add</Text>
            </Button>
          </View>
        </View>
        <HeroLede value={lede.value} label={lede.label} caption={lede.caption} />

        {api.items.length === 0 ? (
          <EmptyState
            icon={ContactIcon}
            title="No contacts yet"
            description="Add the broker, agent or provider you call, then link them from a policy or a to-do."
            action={{ label: 'Add a contact', onPress: () => setForm({ contact: null }), icon: <Plus size={14} className="text-primary-foreground" /> }}
          />
        ) : (
          <ListGroup>
            {api.items.map((c) => {
              const meta = contactMeta(c);
              return (
                <ListItem key={c.id} accessibilityRole="button" onPress={() => setOpenId(c.id)} onLongPress={() => openMenu(c)}>
                  <ListItemLeading>
                    <LeadingTile sectionId="contacts" Icon={ContactIcon} size="sm" />
                  </ListItemLeading>
                  <ListItemContent>
                    <ListItemTitle numberOfLines={1}>{c.name}</ListItemTitle>
                    {meta ? (
                      <ListItemMeta>
                        <Text numberOfLines={1} className="text-caption text-muted-foreground">
                          {meta}
                        </Text>
                      </ListItemMeta>
                    ) : null}
                  </ListItemContent>
                  {c.private ? (
                    <ListItemTrailing>
                      <Lock size={14} className="text-muted-foreground" accessibilityLabel="Just me" />
                    </ListItemTrailing>
                  ) : null}
                </ListItem>
              );
            })}
          </ListGroup>
        )}
      </ScrollView>
      {rowMenu.sheet}
      <ContactSheet
        open={!!open && !form}
        onOpenChange={(next) => !next && close()}
        contact={open}
        linked={open ? api.linkedItems(open.id) : []}
        onEdit={(c) => setForm({ contact: c })}
        onOpenItem={(item) => {
          // The sheet is its own window: close it, or it stays over the next screen.
          close();
          router.push(item.href as never);
        }}
      />
      <ContactFormSheet
        open={!!form}
        onOpenChange={(next) => !next && setForm(null)}
        contact={form?.contact ?? null}
        region={group.region}
        usedCountries={usedCountries}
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
    </ScreenBackground>
  );
}

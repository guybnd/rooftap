// Places (HOUP-836): flats and houses the household pays for or is paid for.
// The Hero is how many (H1); under it, the places as shared line items. A tap
// opens the place's page (PlaceSheet, Guy's pick place A), a long press its
// row menu (Hearth §13.7). What the screen shows and changes comes from core
// (packages/core/src/modules/places/), so this file only binds it.
// Web twin: apps/web/src/app/places/page.tsx.
import * as React from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { House, Plus, WifiOff } from 'lucide-react-native';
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
  ScreenBackground,
  Text,
  toast,
  useRowMenuSheet,
} from '@homeup/ui';
import { placeMeta, placeRowMenu, placesLede, usePlaces, type Place } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { PlaceSheet } from '@/components/places/place-sheet';
import { PlaceFormSheet } from '@/components/places/place-form-sheet';

export default function PlacesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { group, currentUserId, isOnline, loading } = useDataCache();
  const api = usePlaces(group?.id, currentUserId);
  const rowMenu = useRowMenuSheet();
  const openParam = useLocalSearchParams<{ open?: string }>().open;
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<{ place: Place | null } | null>(null);

  // A deep link from search or a contact: /places?open=<id>.
  React.useEffect(() => {
    const id = Array.isArray(openParam) ? openParam[0] : openParam;
    if (id) setOpenId(id);
  }, [openParam]);
  // Closing clears the link, so the same place's link opens it again next time.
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

  const lede = placesLede(api.items);
  const open = api.items.find((p) => p.id === openId) ?? null;
  const remove = (p: Place) => {
    const undo = api.remove(p.id);
    toast.message(`Deleted ${p.name}`, { duration: 4000, action: { label: 'Undo', onPress: undo } });
  };
  const openMenu = (p: Place) =>
    rowMenu.open(placeRowMenu(p, { onOpen: () => setOpenId(p.id), onEdit: () => setForm({ place: p }), onDelete: () => remove(p) }));

  return (
    <ScreenBackground>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 16, paddingBottom: 32, gap: 16 }}
      >
        <View className="flex-row items-center justify-between gap-3">
          <Text numberOfLines={1} className="shrink text-micro-label uppercase text-muted-foreground">
            Places
          </Text>
          <View className="shrink-0 flex-row items-center gap-1.5">
            {!isOnline && (
              <View className="flex-row items-center gap-1 pr-0.5">
                <WifiOff size={12} className="shrink-0 text-muted-foreground" />
                <Text className="text-xs text-muted-foreground">Offline</Text>
              </View>
            )}
            <Button size="sm" onPress={() => setForm({ place: null })}>
              <Plus size={14} className="text-primary-foreground" />
              <Text className="text-sm font-medium text-primary-foreground">Add</Text>
            </Button>
          </View>
        </View>
        <HeroLede value={lede.value} label={lede.label} caption={lede.caption} />

        {api.items.length === 0 ? (
          <EmptyState
            icon={House}
            title="No places yet"
            description="Add a flat you let out or a place you rent, then assign its rent, lease, policies and contacts."
            action={{ label: 'Add a place', onPress: () => setForm({ place: null }), icon: <Plus size={14} className="text-primary-foreground" /> }}
          />
        ) : (
          <ListGroup>
            {api.items.map((p) => (
              <ListItem key={p.id} accessibilityRole="button" onPress={() => setOpenId(p.id)} onLongPress={() => openMenu(p)}>
                <ListItemLeading>
                  <LeadingTile sectionId="places" Icon={House} size="sm" />
                </ListItemLeading>
                <ListItemContent>
                  <ListItemTitle numberOfLines={1}>{p.name}</ListItemTitle>
                  <ListItemMeta>
                    <Text numberOfLines={1} className="text-caption text-muted-foreground">
                      {placeMeta(p)}
                    </Text>
                  </ListItemMeta>
                </ListItemContent>
              </ListItem>
            ))}
          </ListGroup>
        )}
      </ScrollView>
      {rowMenu.sheet}
      <PlaceSheet
        // A fresh sheet per place: no picked month or open picker carries over.
        key={open?.id ?? 'none'}
        open={!!open && !form}
        onOpenChange={(next) => !next && close()}
        groupId={group.id}
        currentUserId={currentUserId}
        place={open}
        onEdit={(p) => setForm({ place: p })}
        onRole={(p, role) => api.update(p.id, { role })}
      />
      <PlaceFormSheet
        open={!!form}
        onOpenChange={(next) => !next && setForm(null)}
        place={form?.place ?? null}
        region={group.region}
        usedCountries={api.items.map((p) => p.country)}
        onSave={(input) => {
          if (form?.place) api.update(form.place.id, input);
          else {
            const id = api.add(input);
            if (id) setOpenId(id);
          }
        }}
        onDelete={
          form?.place
            ? () => {
                const p = form.place!;
                setForm(null);
                setOpenId(null);
                remove(p);
              }
            : undefined
        }
      />
    </ScreenBackground>
  );
}

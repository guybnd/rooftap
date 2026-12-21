// Cars (HOUP-873): the household's cars. The Hero is how many (H1); under
// it, the cars as shared line items. A tap opens the car's page (CarSheet,
// Guy's pick assets B), a long press its row menu (Hearth §13.7). What the
// screen shows and changes comes from core (packages/core/src/modules/cars/),
// so this file only binds it.
// Web twin: apps/web/src/app/cars/page.tsx.
import * as React from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Car as CarIcon, Plus, WifiOff } from '@homeup/ui/src/icons';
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
import { carMeta, carRowMenu, carsLede, useCars, type Car, pageReady } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { CarSheet } from '@/components/cars/car-sheet';
import { CarFormSheet } from '@/components/cars/car-form-sheet';

export default function CarsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { group, currentUserId, isOnline, loading } = useDataCache();
  const api = useCars(group?.id, currentUserId);
  const rowMenu = useRowMenuSheet();
  const openParam = useLocalSearchParams<{ open?: string }>().open;
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<{ car: Car | null } | null>(null);

  // A deep link from search or a contact: /cars?open=<id>.
  React.useEffect(() => {
    const id = Array.isArray(openParam) ? openParam[0] : openParam;
    if (id) setOpenId(id);
  }, [openParam]);
  // Closing clears the link, so the same car's link opens it again next time.
  const close = () => {
    setOpenId(null);
    if (openParam) router.setParams({ open: undefined });
  };

  if (loading || !pageReady(api.loaded, api.items)) {
    return (
      <ScreenBackground className="items-center justify-center">
        <ActivityIndicator />
      </ScreenBackground>
    );
  }
  if (!group) return <NoGroupScreen />;

  const lede = carsLede(api.items);
  const open = api.items.find((p) => p.id === openId) ?? null;
  const remove = (p: Car) => {
    const undo = api.remove(p.id);
    toast.message(`Deleted ${p.name}`, { duration: 4000, action: { label: 'Undo', onPress: undo } });
  };
  const openMenu = (p: Car) =>
    rowMenu.open(carRowMenu(p, { onOpen: () => setOpenId(p.id), onEdit: () => setForm({ car: p }), onDelete: () => remove(p) }));

  return (
    <ScreenBackground>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 16, paddingBottom: 32, gap: 16 }}
      >
        <View className="flex-row items-center justify-between gap-3">
          <Text numberOfLines={1} className="shrink text-micro-label uppercase text-muted-foreground">
            Cars
          </Text>
          <View className="shrink-0 flex-row items-center gap-1.5">
            {!isOnline && (
              <View className="flex-row items-center gap-1 pr-0.5">
                <WifiOff size={12} className="shrink-0 text-muted-foreground" />
                <Text className="text-xs text-muted-foreground">Offline</Text>
              </View>
            )}
            <Button size="sm" onPress={() => setForm({ car: null })}>
              <Plus size={14} className="text-primary-foreground" />
              <Text className="text-sm font-medium text-primary-foreground">Add</Text>
            </Button>
          </View>
        </View>
        <HeroLede value={lede.value} label={lede.label} caption={lede.caption} />

        {api.items.length === 0 ? (
          <EmptyState
            icon={CarIcon}
            title="No cars yet"
            description="Add a car, then link its rego paper, policy, mechanic, care jobs and cost lines."
            action={{ label: 'Add a car', onPress: () => setForm({ car: null }), icon: <Plus size={14} className="text-primary-foreground" /> }}
          />
        ) : (
          <ListGroup>
            {api.items.map((p) => (
              <ListItem key={p.id} accessibilityRole="button" onPress={() => setOpenId(p.id)} onLongPress={() => openMenu(p)}>
                <ListItemLeading>
                  <LeadingTile sectionId="cars" Icon={CarIcon} size="sm" />
                </ListItemLeading>
                <ListItemContent>
                  <ListItemTitle numberOfLines={1}>{p.name}</ListItemTitle>
                  {!!carMeta(p) && (
                    <ListItemMeta>
                      <Text numberOfLines={1} className="text-caption text-muted-foreground">
                        {carMeta(p)}
                      </Text>
                    </ListItemMeta>
                  )}
                </ListItemContent>
              </ListItem>
            ))}
          </ListGroup>
        )}
      </ScrollView>
      {rowMenu.sheet}
      <CarSheet
        // A fresh sheet per car: no open picker carries over.
        key={open?.id ?? 'none'}
        open={!!open && !form}
        onOpenChange={(next) => !next && close()}
        groupId={group.id}
        currentUserId={currentUserId}
        car={open}
        onEdit={(p) => setForm({ car: p })}
      />
      <CarFormSheet
        open={!!form}
        onOpenChange={(next) => !next && setForm(null)}
        car={form?.car ?? null}
        onSave={(input) => {
          if (form?.car) api.update(form.car.id, input);
          else {
            const id = api.add(input);
            if (id) setOpenId(id);
          }
        }}
        onDelete={
          form?.car
            ? () => {
                const p = form.car!;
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

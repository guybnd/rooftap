// Insurance ("Renewals first", Guy's pick 2026-11-29): the Hero is the days
// to the next renewal (H1); the Now card under it is that renewal with its
// two answers, Check prices and Renew; then a year of premiums by month, the
// other policies by renewal date, and one row for the covers the household
// might be missing. What the screen shows and changes comes from core
// (packages/core/src/modules/insurance/), so this file only binds it.
// Web twin: apps/web/src/app/insurance/page.tsx.
import * as React from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, CircleAlert, Plus, Shield, WifiOff } from 'lucide-react-native';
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
  NowCard,
  ScreenBackground,
  Text,
  toast,
  useRowMenuSheet,
} from '@homeup/ui';
import {
  MOTION_DURATIONS_MS,
  policyMeta,
  policyRowMenu,
  premiumShort,
  useInsurance,
  useModules,
  type InsuranceKind,
  type InsurancePolicy,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { KIND_ICON } from '@/features/insurance/kind-icon';
import { PolicyFormSheet } from '@/features/insurance/policy-form-sheet';
import { RenewalSheet } from '@/features/insurance/renewal-sheet';
import { GapsSheet } from '@/features/insurance/gaps-sheet';
import { YearRibbon } from '@/features/insurance/year-ribbon';

type Editing = { policy: InsurancePolicy | null; kind?: InsuranceKind };

/** One sheet's value and open state, kept apart so its exit plays before it unmounts (HOUP-191). */
function useSheetValue<T>() {
  const [value, setValue] = React.useState<T | null>(null);
  const [open, setOpen] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = React.useCallback((next: T) => {
    if (timer.current) clearTimeout(timer.current);
    setValue(next);
    setOpen(true);
  }, []);
  const hide = React.useCallback(() => {
    setOpen(false);
    timer.current = setTimeout(() => setValue(null), MOTION_DURATIONS_MS.exit);
  }, []);
  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return { value, open, show, hide };
}

export default function InsuranceScreen() {
  const insets = useSafeAreaInsets();
  const { group, currentUserId, isOnline, loading } = useDataCache();
  const api = useInsurance(group?.id, currentUserId, group?.region);
  const modules = useModules();
  const costs = modules.feature('insurance.costs');
  const reminders = modules.feature('insurance.reminders');
  const rowMenu = useRowMenuSheet();
  const editing = useSheetValue<Editing>();
  const checking = useSheetValue<string>();
  const [gapsOpen, setGapsOpen] = React.useState(false);

  // A search hit opens its policy.
  const linked = useLocalSearchParams<{ policy?: string }>().policy;
  const linkedPolicy = api.byId(linked);
  const showEditing = editing.show;
  React.useEffect(() => {
    if (linkedPolicy) showEditing({ policy: linkedPolicy });
  }, [linkedPolicy, showEditing]);

  if (loading || (!api.loaded && api.rows.length === 0)) {
    return (
      <ScreenBackground className="items-center justify-center">
        <ActivityIndicator />
      </ScreenBackground>
    );
  }
  if (!group) return <NoGroupScreen />;

  const { lede, card } = api;
  const checked = api.byId(checking.value);
  const addNew = (kind?: InsuranceKind) => editing.show({ policy: null, kind });
  const openMenu = (p: InsurancePolicy) =>
    rowMenu.open(
      policyRowMenu(p, api.home, {
        onEdit: () => editing.show({ policy: p }),
        onCheckPrices: () => checking.show(p.id),
        onRenew: () => api.renew(p),
        onSetStatus: api.extended ? (status) => api.setStatus(p.id, status) : undefined,
        onDelete: () => {
          const undo = api.remove(p.id);
          toast.message(`Removed ${p.title}`, { duration: 4000, action: { label: 'Undo', onPress: undo } });
        },
      }),
    );

  const policyRow = (p: InsurancePolicy) => {
    const meta = policyMeta(p, undefined, group.region ?? undefined);
    const amount = premiumShort(p, api.home);
    return (
      <ListItem key={p.id} accessibilityRole="button" onPress={() => editing.show({ policy: p })} onLongPress={() => openMenu(p)}>
        <ListItemLeading>
          <LeadingTile sectionId="insurance" Icon={KIND_ICON[p.kind]} size="md" />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle numberOfLines={1}>{p.title}</ListItemTitle>
          {meta ? (
            <ListItemMeta>
              <Text numberOfLines={1} className="text-caption text-muted-foreground">
                {meta}
              </Text>
            </ListItemMeta>
          ) : null}
        </ListItemContent>
        {amount ? (
          <ListItemTrailing>
            <Text className="text-sm tabular-nums text-muted-foreground">{amount}</Text>
          </ListItemTrailing>
        ) : null}
      </ListItem>
    );
  };
  // Cancelled policies stay as history, under the list.
  const history =
    api.history.length > 0 ? (
      <View className="gap-2">
        <Text className="px-1 text-sm font-medium text-muted-foreground">Cancelled</Text>
        <ListGroup>{api.history.map(policyRow)}</ListGroup>
      </View>
    ) : null;

  const gapsRow = api.gapsRow ? (
    <ListGroup>
      <ListItem accessibilityRole="button" accessibilityLabel={`${api.gapsRow.title}: ${api.gapsRow.meta}`} onPress={() => setGapsOpen(true)}>
        <ListItemLeading>
          <LeadingTile sectionId="insurance" Icon={CircleAlert} size="md" />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle numberOfLines={1}>{api.gapsRow.title}</ListItemTitle>
          <ListItemMeta>
            <Text numberOfLines={1} className="text-caption text-muted-foreground">
              {api.gapsRow.meta}
            </Text>
          </ListItemMeta>
        </ListItemContent>
        <ListItemTrailing>
          <ChevronRight size={16} className="text-muted-foreground" />
        </ListItemTrailing>
      </ListItem>
    </ListGroup>
  ) : null;

  return (
    <ScreenBackground>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 16, paddingBottom: 32, gap: 16 }}
      >
        <View className="flex-row items-center justify-between gap-3">
          <Text numberOfLines={1} className="shrink text-micro-label uppercase text-muted-foreground">
            Insurance
          </Text>
          <View className="shrink-0 flex-row items-center gap-1.5">
            {!isOnline && (
              <View className="flex-row items-center gap-1 pr-0.5">
                <WifiOff size={12} className="shrink-0 text-muted-foreground" />
                <Text className="text-xs text-muted-foreground">Offline</Text>
              </View>
            )}
            <Button size="sm" onPress={() => addNew()}>
              <Plus size={14} className="text-primary-foreground" />
              <Text className="text-sm font-medium text-primary-foreground">Add</Text>
            </Button>
          </View>
        </View>
        <HeroLede value={lede.value} label={lede.label} caption={lede.caption} tone={lede.passed ? 'warning' : 'neutral'} />

        {api.policies.length === 0 ? (
          <>
            <EmptyState
              icon={Shield}
              title="No policies yet"
              description="Add each policy once: Rooftap reminds you before it renews and puts the premium in Costs."
              action={{ label: 'Add a policy', onPress: () => addNew(), icon: <Plus size={14} className="text-primary-foreground" /> }}
            />
            {gapsRow}
            {history}
          </>
        ) : (
          <>
            {card && (
              <NowCard
                key={card.policy.id}
                sectionId="insurance"
                Icon={KIND_ICON[card.policy.kind]}
                eyebrow={card.passed ? 'Renewal date passed' : 'Up next'}
                eyebrowTone={card.passed ? 'warning' : 'muted'}
                title={card.title}
                meta={card.detail}
                onOpen={() => editing.show({ policy: card.policy })}
                footer={
                  <View className="flex-row gap-2">
                    <Button className="h-10 flex-1 rounded-full" onPress={() => checking.show(card.policy.id)}>
                      <Text className="text-sm font-medium text-primary-foreground">Check prices</Text>
                    </Button>
                    <Button variant="secondary" className="h-10 flex-1 rounded-full" onPress={() => api.renew(card.policy)}>
                      <Text numberOfLines={1} className="text-sm font-medium text-secondary-foreground">
                        {card.renewLabel}
                      </Text>
                    </Button>
                  </View>
                }
              />
            )}
            {api.yearTotals.length > 0 && <YearRibbon api={api} />}
            {api.rest.length > 0 && <ListGroup>{api.rest.map(policyRow)}</ListGroup>}
            {gapsRow}
            {history}
          </>
        )}
      </ScrollView>
      {editing.value && (
        <PolicyFormSheet
          key={editing.value.policy?.id ?? `new-${editing.value.kind ?? ''}`}
          open={editing.open}
          onOpenChange={(o) => !o && editing.hide()}
          policy={editing.value.policy}
          kind={editing.value.kind}
          api={api}
          groupId={group.id}
          currentUserId={currentUserId}
          costs={costs}
          reminders={reminders}
          region={group.region}
        />
      )}
      {checked && <RenewalSheet open={checking.open} onOpenChange={(o) => !o && checking.hide()} policy={checked} api={api} region={group.region} />}
      <GapsSheet
        open={gapsOpen}
        onOpenChange={setGapsOpen}
        api={api}
        onAdd={(kind) => {
          setGapsOpen(false);
          addNew(kind);
        }}
      />
      {rowMenu.sheet}
    </ScreenBackground>
  );
}

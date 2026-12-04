// Insurance (Guy's pick 2026-12-04, "Analyst desk" with the cover map and
// more charts on the phone): the Hero is a year on cover (H1); under it the
// headline numbers, the Now card when a renewal is within 60 days, each
// month's outgoings, the cover map, the 12-month timeline, where the money
// goes and every policy as a row. What the screen shows and changes comes
// from core (packages/core/src/modules/insurance/), so this file only binds it.
// Web twin: apps/web/src/app/insurance/page.tsx.
import * as React from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, CircleAlert, LayoutDashboard, Plus, Shield, WifiOff } from 'lucide-react-native';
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
  memberLabel,
  NowCard,
  ScreenBackground,
  Text,
  toast,
  useRowMenuSheet,
} from '@homeup/ui';
import {
  INSURANCE_PANELS,
  MOTION_DURATIONS_MS,
  coverMap,
  percentLabel,
  policiesByRelevance,
  distinctFirstNames,
  policyMeta,
  policyRowMenu,
  premiumShort,
  renewalChange,
  useInsurance,
  useModules,
  useSaveUserSettings,
  useScreenPanels,
  type InsuranceKind,
  type InsurancePolicy,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { PanelsSheet } from '@/components/panels-sheet';
import { NoGroupScreen } from '@/components/no-group-screen';
import { KIND_ICON } from '@/features/insurance/kind-icon';
import { PolicyFormSheet } from '@/features/insurance/policy-form-sheet';
import { RenewalSheet } from '@/features/insurance/renewal-sheet';
import { GapsSheet } from '@/features/insurance/gaps-sheet';
import { PolicyCardSheet } from '@/features/insurance/policy-card-sheet';
import { CoverMapCard, KpiGrid, OutgoingsCard, SpendCard, TimelineCard } from '@/features/insurance/dashboard';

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
  const { group, currentUserId, isOnline, loading, groupMembers, memberProfiles, userSettings, refresh } = useDataCache();
  const api = useInsurance(group?.id, currentUserId, group?.region);
  const modules = useModules();
  const costs = modules.feature('insurance.costs');
  const reminders = modules.feature('insurance.reminders');
  const rowMenu = useRowMenuSheet();
  const editing = useSheetValue<Editing>();
  const checking = useSheetValue<string>();
  const [gapsOpen, setGapsOpen] = React.useState(false);
  const [panelsOpen, setPanelsOpen] = React.useState(false);
  const canSavePanels = modules.server('screen-panels');
  const savePanels = useSaveUserSettings({ client: getCurrentSupabaseClient, refresh });
  const panels = useScreenPanels('insurance', INSURANCE_PANELS, userSettings?.screen_panels, canSavePanels ? (next) => void savePanels({ screen_panels: next }) : null);

  const members = React.useMemo(() => distinctFirstNames(groupMembers.map((m) => ({ id: m.user_id, label: memberLabel(m.user_id, memberProfiles) }))), [groupMembers, memberProfiles]);
  const map = React.useMemo(() => coverMap(api.rows, members, group?.region), [api.rows, members, group?.region]);
  const nameOf = React.useCallback((id: string) => members.find((m) => m.id === id)?.name ?? 'Someone', [members]);
  // Tapping a policy opens it as an item card; swiping moves through the held policies, most relevant first.
  const ordered = React.useMemo(() => policiesByRelevance(api.rows, api.home), [api.rows, api.home]);
  const carded = useSheetValue<number>();
  const showEditing = editing.show;
  const showCard = carded.show;
  const openCard = React.useCallback(
    (p: InsurancePolicy) => {
      const i = ordered.findIndex((x) => x.id === p.id);
      if (i < 0) showEditing({ policy: p });
      else showCard(i);
    },
    [ordered, showEditing, showCard],
  );

  // A search hit opens its policy, once per link.
  const linked = useLocalSearchParams<{ policy?: string }>().policy;
  const linkedPolicy = api.byId(linked);
  const openedLink = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!linkedPolicy || openedLink.current === linkedPolicy.id) return;
    openedLink.current = linkedPolicy.id;
    openCard(linkedPolicy);
  }, [linkedPolicy, openCard]);

  if (loading || (!api.loaded && api.rows.length === 0)) {
    return (
      <ScreenBackground className="items-center justify-center">
        <ActivityIndicator />
      </ScreenBackground>
    );
  }
  if (!group) return <NoGroupScreen />;

  const { costLede: lede, card } = api;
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
    const change = renewalChange(p, api.home);
    return (
      <ListItem key={p.id} accessibilityRole="button" onPress={() => openCard(p)} onLongPress={() => openMenu(p)}>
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
          <ListItemTrailing className="items-end">
            <Text className="text-sm tabular-nums text-muted-foreground">{amount}</Text>
            {change && change.percent !== 0 ? (
              <Text className={change.percent > 0 ? 'text-xs font-medium text-warning' : 'text-xs font-medium text-success'}>{`${percentLabel(change.percent)} at renewal`}</Text>
            ) : null}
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

  const renderPanel = (id: string) => {
    switch (id) {
      case 'kpis':
        return <KpiGrid api={api} map={map} />;
      case 'timeline':
        return <TimelineCard api={api} onOpen={openCard} />;
      case 'outgoings':
        return <OutgoingsCard api={api} />;
      case 'map':
        return (
          <>
            <CoverMapCard map={map} onOpen={openCard} onAdd={(kind) => addNew(kind)} />
            {gapsRow}
          </>
        );
      case 'spend':
        return <SpendCard api={api} />;
      case 'policies':
        return api.rest.length > 0 ? <ListGroup>{api.rest.map(policyRow)}</ListGroup> : null;
      default:
        return null;
    }
  };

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
            {api.policies.length > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel="Choose panels" onPress={() => setPanelsOpen(true)} className="size-9 items-center justify-center rounded-full">
                <LayoutDashboard size={18} className="text-muted-foreground" />
              </Pressable>
            )}
            <Button size="sm" onPress={() => addNew()}>
              <Plus size={14} className="text-primary-foreground" />
              <Text className="text-sm font-medium text-primary-foreground">Add</Text>
            </Button>
          </View>
        </View>
        <HeroLede value={lede.value} label={lede.label} caption={lede.caption} />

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
                eyebrow={card.eyebrow}
                eyebrowTone={card.passed ? 'warning' : 'muted'}
                title={card.title}
                meta={card.detail}
                onOpen={() => openCard(card.policy)}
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
            {panels.arranged.filter((p) => p.shown).map((p) => (
              <React.Fragment key={p.id}>{renderPanel(p.id)}</React.Fragment>
            ))}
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
      {carded.value != null && ordered.length > 0 && (
        <PolicyCardSheet
          open={carded.open}
          onOpenChange={(o) => !o && carded.hide()}
          policies={ordered}
          index={Math.min(carded.value, ordered.length - 1)}
          onIndexChange={showCard}
          home={api.home}
          region={group.region}
          nameOf={nameOf}
          onEdit={(p) => {
            carded.hide();
            editing.show({ policy: p });
          }}
          onCheckPrices={(p) => {
            carded.hide();
            checking.show(p.id);
          }}
        />
      )}
      <PanelsSheet open={panelsOpen} onOpenChange={setPanelsOpen} panels={panels} />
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

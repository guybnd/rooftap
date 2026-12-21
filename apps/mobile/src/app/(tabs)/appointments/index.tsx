// HOUP-81: native Appointments — new route (web has no dedicated Appointments
// screen component either; it renders /appointments as a Home-Search
// navItem). Live data via HOUP-86's native StoreEnvironment + useDataCache()
// provider, reusing @homeup/core's appointments$/apartments$/agents$ stores
// verbatim (HOUP-73) — no new core code.
//
// Trimmed vs. apps/web/src/app/appointments/page.tsx (day-grouped list with
// transit-leg timing, map-route waypoints, per-apartment comment threads,
// CalendarSuggestions' /api/calendar/* Google-sync widget, and the .ics
// export — all deferred, see appointment-row.tsx/appointment-modal.tsx's
// header comments for why each is out of scope for this pass). Kept: a
// day-grouped upcoming list, book/edit/delete via one modal, and a simple
// apartment picker for booking a new viewing.
//
// Reachable via router.push('/appointments') from apps/mobile/src/app/
// homesearch/index.tsx's placeholder — Home Search itself isn't ported yet
// (still SectionPlaceholderScreen), so this ticket adds one direct entry
// point rather than the full Home Search nav.
//
// HOUP-208: ScrollView -> FlashList. Day-header/upcoming-row/past-toggle/
// past-row rows now flatten into one array (`getItemType` per row kind,
// mirroring HOUP-207's groceries.tsx custom-union pattern rather than the
// shared flattenGroups helper, since the past section's rows render
// differently from the upcoming section's AppointmentRow and neither the
// past-toggle row nor the day count fit the shared SectionRow<T> shape).
// Everything above the list (lede, pulse strip) hoists into
// ListHeaderComponent.
//
// Hearth v2 pass (mirrors web): head action reads "Book"; times are 12-hour
// ("10:30 AM", H6); the pulse strip only shows a tile that says something
// the Hero doesn't ("This week" when fewer than all upcoming, "Optional"
// when any; empty chrome hides at zero); the empty state is the shared
// EmptyState (no dashed box); day headers keep their muted micro label and
// say "1 viewing"; past rows read address first with "Sat, Oct 17 · 10:30 AM"
// trailing; the picker sheet is "Book a viewing" with 44px rows.
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { CalendarDays, ChevronDown, Plus } from '@homeup/ui/src/icons';
import { Text, BottomSheet, Button, EmptyState, HeroLede, Input, PulseTile, ScreenBackground, cn, ListSlice, useListCards, type RowPos, GroupLabel, SkeletonPage } from '@homeup/ui';
import {
  agents$,
  apartments$,
  appointments$,
  MOTION_DURATIONS_MS,
  useReconnectSync,
  useStoreHelpers,
  useStoreLoaded,
  appointmentClockTime,
  bookableApartments,
  formatRelativeDay,
  relativeDayFragment,
  useAppointmentsOverview,
  toISODate,
  type Agent,
  type Apartment,
  type Appointment,
  pageReady,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { AppointmentRow } from '@/features/appointments/appointment-row';
import { AppointmentModal } from '@/features/appointments/appointment-modal';
import { useRows } from '@homeup/core';

// HOUP-208: the flattened row union feeding FlashList — a day-header row per
// upcoming day group, its AppointmentRows, one past-section toggle row, and
// (once expanded) the past rows themselves (a compact inline layout, not
// AppointmentRow — mirrors the pre-FlashList markup exactly).
type AppointmentFlatRow =
  | { kind: 'day-header'; id: string; label: string; count: number }
  | { kind: 'upcoming'; id: string; appointment: Appointment; pos: RowPos }
  | { kind: 'past-toggle'; id: string; count: number }
  | { kind: 'past'; id: string; appointment: Appointment; pos: RowPos };

function appointmentRowSpacing(prev: AppointmentFlatRow | undefined, current: AppointmentFlatRow): string | undefined {
  if (!prev) return undefined;
  if (current.kind === 'day-header') return 'mt-5';
  if (prev.kind === 'day-header') return 'mt-2';
  if (current.kind === 'past-toggle') return 'mt-1';
  if (prev.kind === 'past-toggle') return 'mt-2';
  return undefined;
}

export default function AppointmentsSectionScreen() {
  const insets = useSafeAreaInsets();
  const { group, currentUserId, userSettings, loading: cacheLoading } = useDataCache();

  const appts$ = appointments$(group?.id);
  useReconnectSync(appts$);
  const { writeRow, softDeleteRow } = useStoreHelpers(appts$, currentUserId);

  const apartmentsStore$ = apartments$(group?.id);
  useReconnectSync(apartmentsStore$);
  const { patchRow: patchApartment } = useStoreHelpers(apartmentsStore$, currentUserId);
  const agentsStore$ = agents$(group?.id);
  useReconnectSync(agentsStore$);
  const { writeRow: writeAgent } = useStoreHelpers(agentsStore$, currentUserId);

  const appointments = useRows(appts$);
  const apartments = useRows(apartmentsStore$);
  const agents = useRows(agentsStore$);

  const storeLoaded = useStoreLoaded(appts$, apartmentsStore$, agentsStore$);

  const [editingAppointment, setEditingAppointment] = React.useState<Appointment | null>(null);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [bookingModalOpen, setBookingModalOpen] = React.useState(false);
  const [bookingApartmentId, setBookingApartmentId] = React.useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [pickerSearch, setPickerSearch] = React.useState('');
  const [showPast, setShowPast] = React.useState(false);

  const durationMinutes = userSettings?.appointment_duration_minutes ?? 20;

  // Hero lede caption (the next viewing) + pulse strip (Hearth H1/H3, mirrors apps/web).
  const { upcomingGroups, upcomingCount, past, nextApartment, nextDate, thisWeekCount, optionalCount, showWeek, showOptional } =
    useAppointmentsOverview(appointments, apartments);

  // Lookups by id through a Map, built once per change, not a scan per row.
  const apartmentMap = React.useMemo(() => {
    const m = new Map<string, Apartment>();
    for (const a of apartments) if (!m.has(a.id)) m.set(a.id, a);
    return m;
  }, [apartments]);
  const agentMap = React.useMemo(() => {
    const m = new Map<string, Agent>();
    for (const a of agents) if (!m.has(a.id)) m.set(a.id, a);
    return m;
  }, [agents]);
  const apartmentById = React.useCallback((id: string) => apartmentMap.get(id) ?? null, [apartmentMap]);
  const agentFor = React.useCallback(
    (apt: Apartment | null) => (apt?.agent_id ? agentMap.get(apt.agent_id) ?? null : null),
    [agentMap]
  );

  const filteredApartments = bookableApartments(apartments, pickerSearch);

  // HOUP-208: flatten day-grouped upcoming rows + the past-section toggle +
  // (once expanded) past rows into one FlashList data array. Past rows with
  // no resolvable apartment are skipped, matching the pre-FlashList `if
  // (!apt) return null` — computed here instead so it doesn't shift `pos`.
  const flatData = React.useMemo<AppointmentFlatRow[]>(() => {
    const rows: AppointmentFlatRow[] = [];
    for (const dayAppointments of upcomingGroups) {
      const first = new Date(dayAppointments[0].scheduled_at);
      rows.push({ kind: 'day-header', id: `day-header:${toISODate(first)}`, label: formatRelativeDay(first), count: dayAppointments.length });
      const lastIndex = dayAppointments.length - 1;
      dayAppointments.forEach((appt, index) => {
        const pos: RowPos = dayAppointments.length === 1 ? 'only' : index === 0 ? 'first' : index === lastIndex ? 'last' : 'middle';
        rows.push({ kind: 'upcoming', id: appt.id, appointment: appt, pos });
      });
    }
    if (past.length > 0) {
      rows.push({ kind: 'past-toggle', id: 'past-toggle', count: past.length });
      if (showPast) {
        const resolvable = past.filter((a) => apartmentById(a.apartment_id));
        const lastIndex = resolvable.length - 1;
        resolvable.forEach((appt, index) => {
          const pos: RowPos = resolvable.length === 1 ? 'only' : index === 0 ? 'first' : index === lastIndex ? 'last' : 'middle';
          rows.push({ kind: 'past', id: appt.id, appointment: appt, pos });
        });
      }
    }
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upcomingGroups, past, showPast, apartmentById]);
  // Each row's card, so a day's viewings (and its label) move as one in the page's arrive (HOUP-783).
  const cards = useListCards(flatData);

  // Stable between renders that change no row: FlashList then skips the rows.
  const renderItem = React.useCallback<ListRenderItem<AppointmentFlatRow>>(({ item: row, index }) => {
    const prev = index > 0 ? flatData[index - 1] : undefined;
    const spacing = appointmentRowSpacing(prev, row);
    if (row.kind === 'day-header') {
      return (
        <ListSlice card={cards.get(row.id) ?? row.id} className={cn('flex-row items-baseline gap-1.5 px-1', spacing)}>
          {/* Hearth v2 (H2): muted like the Home feed's day headers; coral means interactive. */}
          <GroupLabel>{row.label}</GroupLabel>
          <Text className="text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {row.count} viewing{row.count !== 1 ? 's' : ''}
          </Text>
        </ListSlice>
      );
    }
    if (row.kind === 'past-toggle') {
      return (
        <ListSlice card={cards.get(row.id) ?? row.id} className={cn('self-start', spacing)}>
        <Pressable
          onPress={() => setShowPast((v) => !v)}
          className="min-h-[44px] flex-row items-center gap-2 px-1"
          accessibilityRole="button"
          accessibilityState={{ expanded: showPast }}
        >
          <ChevronDown
            size={16}
            className="text-muted-foreground"
            style={{ transform: [{ rotate: showPast ? '180deg' : '0deg' }] }}
          />
          <Text className="text-sm font-medium text-muted-foreground">Past viewings</Text>
          <Text className="text-sm text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {row.count}
          </Text>
        </Pressable>
        </ListSlice>
      );
    }
    if (row.kind === 'past') {
      const apt = apartmentById(row.appointment.apartment_id);
      if (!apt) return null;
      const date = new Date(row.appointment.scheduled_at);
      return (
        // The dimming sits inside the slice: the slice's own opacity is the page move's.
        <ListSlice card={cards.get(row.id) ?? row.id} pos={row.pos} className={spacing}>
          <View className="min-h-[44px] flex-row items-center gap-3 px-4 py-2.5 opacity-60">
          <Text className="flex-1 text-body text-foreground" numberOfLines={1}>
            {apt.address}
          </Text>
          <Text className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {formatRelativeDay(date)} · {appointmentClockTime(date)}
          </Text>
          </View>
        </ListSlice>
      );
    }
    // upcoming
    const apt = apartmentById(row.appointment.apartment_id);
    return (
      <ListSlice card={cards.get(row.id) ?? row.id} pos={row.pos} className={spacing}>
        <AppointmentRow
          appointment={row.appointment}
          apartment={apt}
          agent={agentFor(apt)}
          onEdit={(a) => { setEditingAppointment(a); setModalOpen(true); }}
          onDelete={(a) => softDeleteRow(a.id)}
        />
      </ListSlice>
    );
  }, [flatData, cards, showPast, apartmentById, agentFor, softDeleteRow]);

  if (cacheLoading || !pageReady(storeLoaded, appointments)) {
    return (
      <SkeletonPage />
    );
  }

  if (!group) {
    return <NoGroupScreen />;
  }

  const editingApartment = editingAppointment ? apartmentById(editingAppointment.apartment_id) : null;
  const bookingApartment = bookingApartmentId ? apartmentById(bookingApartmentId) : null;

  // Unlike tasks/groceries/costs' own ListHeaderComponent, this header has no
  // TextInput — the picker's search field lives inside the BottomSheet below,
  // not this header — so there's no focus-loss risk from a fresh element each
  // render; skipping the useMemo wrapper those screens need for their inputs.
  const listHeader = (
    <View className="gap-4 pb-5">
      {/* H1: one lede. Hearth v2 (Pulse): the upcoming count is a Hero
          number, the next viewing its caption; the screen's name and its
          action sit on the label row above it. */}
      <View className="flex-row items-center justify-between gap-3">
        <Text className="text-micro-label uppercase text-muted-foreground">Appointments</Text>
        <Button size="sm" onPress={() => { setPickerSearch(''); setPickerOpen(true); }}>
          <Plus size={14} className="text-primary-foreground" />
          <Text className="text-sm font-medium text-primary-foreground">Book</Text>
        </Button>
      </View>
      <HeroLede
        value={upcomingCount}
        label="upcoming"
        caption={
          nextDate ? (
            <>
              Next: {relativeDayFragment(nextDate)}{' '}
              <Text className="text-data-fragment text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                {appointmentClockTime(nextDate)}
              </Text>
              {nextApartment?.address ? ` · ${nextApartment.address}` : null}
            </>
          ) : undefined
        }
      />

      {/* H1: no Upcoming tile, the Hero already counts it; "This week" only
          when fewer than all upcoming, "Optional" only when any. */}
      {showWeek || showOptional ? (
        <View className="flex-row gap-2">
          {showWeek && (
            <View className="flex-1">
              <PulseTile label="This week" value={thisWeekCount} />
            </View>
          )}
          {showOptional && (
            <View className="flex-1">
              <PulseTile label="Optional" value={optionalCount} tone="warning" />
            </View>
          )}
        </View>
      ) : null}

      {upcomingCount === 0 && past.length === 0 && (
        <EmptyState
          icon={CalendarDays}
          title="No viewings booked"
          description="Book one for any listing you're tracking"
        />
      )}
    </View>
  );

  return (
    <ScreenBackground>
      <FlashList
        data={flatData}
        keyExtractor={(row) => row.id}
        getItemType={(row) => row.kind}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 96,
        }}
      />

      {/* HOUP-191: always render — only `open` toggles — so the sheet's
          250ms exit animation gets to play instead of being unmounted
          mid-animation by a wrapping `{x && (...)}` (same fix as
          apps/mobile/src/app/(tabs)/calendar/index.tsx). Every close path flips
          `open` first and defers clearing the edited item (plus its store
          write) until after MOTION_DURATIONS_MS.exit. */}
      <AppointmentModal
        key={editingAppointment?.id ?? 'edit-appointment'}
        open={modalOpen}
        appointment={editingAppointment ?? undefined}
        apartmentId={editingAppointment?.apartment_id ?? ''}
        apartment={editingApartment}
        agent={agentFor(editingApartment)}
        groupId={group.id}
        currentUserId={currentUserId}
        defaultDurationMinutes={durationMinutes}
        onClose={() => { setModalOpen(false); setTimeout(() => setEditingAppointment(null), MOTION_DURATIONS_MS.exit); }}
        onSave={(saved) => {
          setModalOpen(false);
          setTimeout(() => { writeRow(saved); setEditingAppointment(null); }, MOTION_DURATIONS_MS.exit);
        }}
        onDelete={(id) => {
          setModalOpen(false);
          setTimeout(() => { softDeleteRow(id); setEditingAppointment(null); }, MOTION_DURATIONS_MS.exit);
        }}
      />

      <AppointmentModal
        key={bookingApartmentId ? `new-${bookingApartmentId}` : 'new-booking'}
        open={bookingModalOpen}
        apartmentId={bookingApartmentId ?? ''}
        apartment={bookingApartment}
        agent={agentFor(bookingApartment)}
        agents={agents}
        groupId={group.id}
        currentUserId={currentUserId}
        defaultDurationMinutes={durationMinutes}
        onClose={() => { setBookingModalOpen(false); setTimeout(() => setBookingApartmentId(null), MOTION_DURATIONS_MS.exit); }}
        onSave={(created) => {
          setBookingModalOpen(false);
          setTimeout(() => { writeRow(created); setBookingApartmentId(null); }, MOTION_DURATIONS_MS.exit);
        }}
        onSaveAgent={writeAgent}
        onAssignApartmentAgent={(apartmentId, agentId) => patchApartment(apartmentId, { agent_id: agentId })}
      />

      <BottomSheet open={pickerOpen} onOpenChange={setPickerOpen}>
        <View className="gap-3 px-4 pb-2 pt-1">
          <Text className="font-heading text-title font-medium text-foreground">Book a viewing</Text>
          <Input value={pickerSearch} onChangeText={setPickerSearch} placeholder="Search by address" autoFocus />
          <ScrollView className="max-h-72">
            <View className="gap-1">
              {filteredApartments.slice(0, 20).map((apt) => (
                <Pressable
                  key={apt.id}
                  onPress={() => { setBookingApartmentId(apt.id); setBookingModalOpen(true); setPickerOpen(false); setPickerSearch(''); }}
                  className="min-h-[44px] justify-center rounded-lg px-3 py-2 active:bg-muted"
                >
                  <Text className="text-sm font-medium text-foreground">
                    {apt.address}
                    {apt.suburb ? <Text className="font-normal text-muted-foreground">, {apt.suburb}</Text> : null}
                  </Text>
                </Pressable>
              ))}
              {filteredApartments.length === 0 && (
                <Text className="px-3 py-2 text-sm text-muted-foreground">No apartments match.</Text>
              )}
            </View>
          </ScrollView>
        </View>
      </BottomSheet>
    </ScreenBackground>
  );
}

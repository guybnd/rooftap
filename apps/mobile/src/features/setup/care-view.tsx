// Home care (module `home-care`): Home Setup's Care view, native twin of
// apps/web/src/app/setup/care/care-view.tsx. Jobs in due order, by season or
// by room; only ever added from the picker or by hand, and each one's
// schedule and reminder can be changed or switched off.
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, ChevronDown, LayoutDashboard, MoreHorizontal, Plus, Sparkles, Wrench } from '@homeup/ui/src/icons';
import {
  Text,
  ActionMenu,
  Button,
  FloatingBar,
  FLOATING_BAR_CLEARANCE,
  HeroLede,
  ItemFormSheet,
  LeadingTile,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemTitle,
  ListItemTrailing,
  SegmentMeter,
  SegmentedControl,
  haptics,
  cn,
  type ActionMenuAnchor,
  type ActionMenuItem,
} from '@homeup/ui';
import {
  CARE_PANELS,
  CARE_SNOOZE_OPTIONS,
  careWear,
  useSavedScreenPanels,
  useCarePage,
  careJobFacts,
  careOffFacts,
  careDue,
  careEveryLabel,
  seasonLabel,
  suggestionSchedule,
  useCarePicker,
  type CareJob,
  type GroupMember,
  type MemberProfiles,
  CARE_MODES,
} from '@homeup/core';
import { sectionIconFor } from '@/lib/section-icons';
import { CareJobSheet } from './care-job-sheet';
import { CareKpiGrid, CareYearStrip, WearBar } from './care-desk';
import { PanelsSheet } from '@/components/panels-sheet';
import { useDataCache } from '@/lib/data-cache';
import { useSettingsApp } from '@/lib/use-save-settings';
import { FocusScroll, FocusTarget, useFocusId } from '@/components/focus-flash';

const DUE_TONE = { overdue: 'text-destructive', soon: 'text-warning', later: 'text-muted-foreground' } as const;
const SETUP_SECTION = { id: 'setup', Icon: sectionIconFor('setup') };

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <Text className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{children}</Text>;
}

function PickerList({ picker, southern }: { picker: ReturnType<typeof useCarePicker>; southern: boolean }) {
  const { groups, state, toggle, toggleSkip } = picker;
  if (groups.length === 0) {
    return <Text className="px-1 py-4 text-body text-muted-foreground">Every suggestion is already on your list.</Text>;
  }
  return (
    <View className="gap-4">
      {groups.map((g) => {
        const skipped = state.skipped.has(g.area);
        return (
          <View key={g.area} className="gap-1.5">
            <View className="flex-row items-center justify-between px-1">
              <SectionLabel>{g.label}</SectionLabel>
              <Pressable onPress={() => (haptics.select(), toggleSkip(g.area))} accessibilityRole="button" accessibilityState={{ selected: skipped }} hitSlop={8}>
                <Text className={cn('text-xs font-medium', skipped ? 'text-primary' : 'text-muted-foreground')}>{skipped ? 'Show these' : 'Not for us'}</Text>
              </Pressable>
            </View>
            {skipped ? (
              <Text className="px-1 text-xs text-muted-foreground">Hidden. You can bring them back from the Hidden list.</Text>
            ) : (
              <View className="overflow-hidden rounded-2xl bg-muted/40">
                {g.suggestions.map((s, i) => {
                  const on = state.picked.has(s.id);
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => (haptics.select(), toggle(s.id))}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      className={cn('min-h-12 flex-row items-start gap-3 px-3 py-2.5', i > 0 && 'border-t border-border')}
                    >
                      <View className={cn('mt-0.5 h-5 w-5 items-center justify-center rounded-md border', on ? 'border-primary bg-primary' : 'border-border')}>
                        {on && <Check size={14} strokeWidth={3} className="text-primary-foreground" />}
                      </View>
                      <View className="min-w-0 flex-1">
                        <Text className="text-body font-medium text-foreground">{s.title}</Text>
                        <Text className="text-xs text-muted-foreground">
                          {careEveryLabel(suggestionSchedule(s, southern), southern)}
                          {s.why ? ` · ${s.why}` : ''}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

export function CareView({
  header,
  groupId,
  currentUserId,
  region,
  groupMembers,
  memberProfiles,
  setupRooms,
}: {
  /** The Setting up / Care switch, drawn at the top of the scroll. */
  header: React.ReactNode;
  groupId: string | undefined;
  currentUserId: string | null;
  region: string | null | undefined;
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  setupRooms: string[];
}) {
  const insets = useSafeAreaInsets();
  // A link to one job (?view=care&focus=<id>, the Assistant's rows): scroll to it and flash it.
  const focusId = useFocusId();
  const scrollRef = React.useRef<ScrollView>(null);
  const page = useCarePage({ groupId, currentUserId, region, memberProfiles, setupRooms });
  const { care, southern, today, mode, setMode, overview, due, seasons, rooms, starter } = page;
  const { userSettings } = useDataCache();
  const { panels, sheet: panelsSheet, choose: choosePanels } = useSavedScreenPanels('care', CARE_PANELS, userSettings?.screen_panels, useSettingsApp());
  const { onClose: closeJobSheet, ...jobSheet } = page.jobSheet;
  const [menu, setMenu] = React.useState<{ job: CareJob; anchor: ActionMenuAnchor } | null>(null);
  const sheetPicker = useCarePicker(page.jobs, region, false);

  const menuItems: ActionMenuItem[] = menu
    ? [
        { key: 'skip', label: 'Skip this time', onPress: () => (setMenu(null), care.skip(menu.job.id)) },
        ...CARE_SNOOZE_OPTIONS.map((o) => ({
          key: `snooze-${o.days}`,
          label: `Push back ${o.label.toLowerCase()}`,
          onPress: () => (setMenu(null), care.snooze(menu.job.id, o.days)),
        })),
        { key: 'edit', label: 'Change schedule', onPress: () => (setMenu(null), page.open(menu.job)) },
        { key: 'pause', label: 'Pause', onPress: () => (setMenu(null), care.setState(menu.job.id, 'paused')) },
        { key: 'hide', label: "We don't have this", onPress: () => (setMenu(null), care.setState(menu.job.id, 'hidden')) },
      ]
    : [];

  const row = (job: CareJob) => (
    <FocusTarget key={job.id} focused={job.id === focusId}>
      <CareRow job={job} today={today} southern={southern} showRoom={mode !== 'rooms'} onOpen={() => page.open(job)} onDone={() => page.finish(job)} onMore={(anchor) => setMenu({ job, anchor })} />
    </FocusTarget>
  );

  const scrollPad = { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 96 };

  const sheets = (
    <>
      <CareJobSheet onOpenChange={(o) => !o && closeJobSheet()} groupMembers={groupMembers} memberProfiles={memberProfiles} {...jobSheet} />
      <ItemFormSheet
        open={page.suggestions.open}
        onOpenChange={(o) => {
          if (o) sheetPicker.reset();
          page.suggestions.setOpen(o);
        }}
        section={SETUP_SECTION}
        title="Add from suggestions"
        submitLabel={
          sheetPicker.state.picked.size > 0
            ? `Add ${sheetPicker.state.picked.size} ${sheetPicker.state.picked.size === 1 ? 'job' : 'jobs'}`
            : sheetPicker.state.skipped.size > 0
              ? 'Save'
              : 'Add'
        }
        canSubmit={sheetPicker.state.picked.size > 0 || sheetPicker.state.skipped.size > 0}
        onSubmit={() => {
          const { picked, hidden: h } = sheetPicker.result();
          care.addSuggestions(picked, h);
          page.suggestions.setOpen(false);
        }}
      >
        <PickerList picker={sheetPicker} southern={southern} />
      </ItemFormSheet>
      <ActionMenu anchor={menu?.anchor ?? null} onClose={() => setMenu(null)} items={menuItems} />
    </>
  );

  if (!page.loaded) {
    return (
      <ScrollView className="flex-1" contentContainerClassName="gap-4 px-4" contentContainerStyle={scrollPad}>
        {header}
      </ScrollView>
    );
  }

  if (page.firstRun) {
    return (
      <>
        <ScrollView className="flex-1" contentContainerClassName="gap-5 px-4" contentContainerStyle={{ ...scrollPad, paddingBottom: FLOATING_BAR_CLEARANCE + 16 }}>
          {header}
          <View className="gap-1.5">
            <Text className="font-heading text-2xl font-bold text-foreground">What does your home need?</Text>
            <Text className="text-body text-muted-foreground">
              Tick the jobs you want reminders for. Each one starts at a relaxed pace, and you can change how often, who does it, or switch it off later. Nothing is added unless you pick it.
            </Text>
          </View>
          <PickerList picker={starter.picker} southern={southern} />
        </ScrollView>
        <FloatingBar className="p-2">
          <Button variant="outline" className="flex-1" onPress={page.add}>
            <Text className="font-medium text-foreground">Add your own</Text>
          </Button>
          <Button
            className="flex-1"
            disabled={!starter.canAdd}
            onPress={starter.add}
          >
            <Text className="font-semibold text-primary-foreground">{starter.label}</Text>
          </Button>
        </FloatingBar>
        {sheets}
      </>
    );
  }

  const caption = [overview.overdue > 0 ? `${overview.overdue} overdue` : null, `${overview.active} on the schedule`].filter(Boolean).join(' · ');

  return (
    <FocusScroll scrollRef={scrollRef}>
      <ScrollView ref={scrollRef} className="flex-1" contentContainerClassName="gap-5 px-4" contentContainerStyle={scrollPad}>
        {header}
        <HeroLede value={overview.dueThisMonth} label="due this month" caption={caption} />
        <View className="flex-row gap-2">
          <Button variant="outline" className="flex-1" onPress={page.suggest}>
            <Sparkles size={16} className="text-foreground" />
            <Text className="font-medium text-foreground">Suggestions</Text>
          </Button>
          <Button className="flex-1" onPress={page.add}>
            <Plus size={16} className="text-primary-foreground" />
            <Text className="font-semibold text-primary-foreground">Add job</Text>
          </Button>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose panels" onPress={choosePanels} className="size-11 items-center justify-center rounded-full">
            <LayoutDashboard size={18} className="text-muted-foreground" />
          </Pressable>
        </View>
        {panels.arranged
          .filter((p) => p.shown)
          .map((panel) =>
            panel.id === 'kpis' ? (
              <CareKpiGrid key="kpis" kpis={page.kpis} nameOf={page.nameOf} />
            ) : panel.id === 'year' ? (
              <CareYearStrip key="year" weeks={page.year.weeks} from={page.year.from} />
            ) : (
              <View key="jobs" className="gap-5">
              <SegmentedControl options={CARE_MODES} value={mode} onChange={setMode} size="sm" accessibilityLabel="Show jobs" />

              {overview.active === 0 && (
                <Text className="rounded-3xl bg-card px-4 py-3 text-body text-muted-foreground">Nothing is scheduled. Add a job, or bring one back from the paused list.</Text>
              )}

              {mode === 'due' && (
                <View className="gap-4">
                  {due.soon.length > 0 && (
                    <View className="gap-2">
                      <SectionLabel>Next 30 days</SectionLabel>
                      <ListGroup>{due.soon.map(row)}</ListGroup>
                    </View>
                  )}
                  {due.later.length > 0 && (
                    <View className="gap-2">
                      <SectionLabel>Later</SectionLabel>
                      <ListGroup>{due.later.map(row)}</ListGroup>
                    </View>
                  )}
                </View>
              )}

              {mode === 'seasons' && (
                <View className="gap-4">
                  {seasons.map((s) => {
                    return (
                      <View key={s.from} className="gap-2">
                        <View className="flex-row items-baseline justify-between px-1">
                          <Text className="font-heading text-base font-semibold text-foreground">
                            {seasonLabel(s.season)}
                            {s.current ? ', now' : ''}
                          </Text>
                          <Text className="text-xs text-muted-foreground">
                            {s.months}
                            {s.total > 0 ? ` · ${s.done} of ${s.total} done` : ''}
                          </Text>
                        </View>
                        {s.total > 0 && <SegmentMeter done={s.done} total={s.total} className="px-1" />}
                        {s.jobs.length > 0 ? <ListGroup>{s.jobs.map(row)}</ListGroup> : <Text className="px-1 text-body text-muted-foreground">Nothing due.</Text>}
                      </View>
                    );
                  })}
                </View>
              )}

              {mode === 'rooms' && (
                <View className="gap-4">
                  {rooms.map((r) => (
                    <View key={r.room} className="gap-2">
                      <View className="flex-row items-baseline justify-between px-1">
                        <Text className="font-heading text-base font-semibold text-foreground">{r.room}</Text>
                        <Text className={cn('text-xs', r.overdue > 0 ? 'text-destructive' : 'text-muted-foreground')}>
                          {r.overdue > 0 ? `${r.overdue} overdue` : `${r.jobs.length} ${r.jobs.length === 1 ? 'job' : 'jobs'}`}
                        </Text>
                      </View>
                      <ListGroup>{r.jobs.map(row)}</ListGroup>
                    </View>
                  ))}
                </View>
              )}
              </View>
            ),
          )}

        {page.offLists.map((l) => (
          <OffList
            key={l.key}
            title={l.title}
            hint={l.hint}
            open={l.open}
            onToggle={l.toggle}
            jobs={l.jobs}
            southern={southern}
            today={today}
            actionLabel={l.actionLabel}
            onAction={l.act}
            onOpen={page.open}
          />
        ))}
      </ScrollView>
      {sheets}
      <PanelsSheet {...panelsSheet} />
    </FocusScroll>
  );
}

function CareRow({
  job,
  today,
  southern,
  showRoom,
  onOpen,
  onDone,
  onMore,
}: {
  job: CareJob;
  today: string;
  southern: boolean;
  showRoom: boolean;
  onOpen: () => void;
  onDone: () => void;
  onMore: (anchor: ActionMenuAnchor) => void;
}) {
  const moreRef = React.useRef<View>(null);
  const when = careDue(job, today);
  const wear = careWear(job, today);
  const facts = careJobFacts(job, southern, showRoom);
  return (
    <ListItem onPress={onOpen} accessibilityRole="button" accessibilityLabel={job.title}>
      <LeadingTile sectionId="setup" Icon={Wrench} size="sm" />
      <ListItemContent>
        <ListItemTitle>{job.title}</ListItemTitle>
        <Text className="text-xs text-muted-foreground" numberOfLines={1}>
          {when && <Text className={cn('font-medium', DUE_TONE[when.tone])}>{when.text}</Text>}
          {when && facts ? ' · ' : ''}
          {facts}
        </Text>
        {wear && <WearBar wear={wear} className="mt-1.5" />}
      </ListItemContent>
      <ListItemTrailing>
        <Pressable onPress={onDone} accessibilityRole="button" accessibilityLabel={`Done: ${job.title}`} className="min-h-11 justify-center rounded-lg px-2.5">
          <Text className="font-medium text-primary">Done</Text>
        </Pressable>
        <View ref={moreRef} collapsable={false}>
          <Pressable
            onPress={() => moreRef.current?.measureInWindow((x, y, width, height) => onMore({ x, y, width, height }))}
            accessibilityRole="button"
            accessibilityLabel={`More for ${job.title}`}
            className="h-11 w-9 items-center justify-center"
          >
            <MoreHorizontal size={18} className="text-muted-foreground" />
          </Pressable>
        </View>
      </ListItemTrailing>
    </ListItem>
  );
}

function OffList({
  title,
  hint,
  open,
  onToggle,
  jobs,
  southern,
  today,
  actionLabel,
  onAction,
  onOpen,
}: {
  title: string;
  hint?: string;
  open: boolean;
  onToggle: () => void;
  jobs: CareJob[];
  southern: boolean;
  today: string;
  actionLabel: string;
  onAction: (job: CareJob) => void;
  onOpen: (job: CareJob) => void;
}) {
  return (
    <View className="gap-2">
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} className="min-h-11 flex-row items-center gap-1.5 px-1">
        <SectionLabel>
          {title} ({jobs.length})
        </SectionLabel>
        <View className="ml-auto" style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
          <ChevronDown size={16} className="text-muted-foreground" />
        </View>
      </Pressable>
      {open && (
        <>
          {hint && <Text className="px-1 text-xs text-muted-foreground">{hint}</Text>}
          <ListGroup>
            {jobs.map((j) => (
              <ListItem key={j.id} onPress={() => onOpen(j)} accessibilityRole="button">
                <ListItemContent>
                  <ListItemTitle className="text-muted-foreground">
                    {j.title}
                  </ListItemTitle>
                  <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                    {careOffFacts(j, southern, today)}
                  </Text>
                </ListItemContent>
                <ListItemTrailing>
                  <Pressable onPress={() => onAction(j)} accessibilityRole="button" className="min-h-11 justify-center rounded-lg px-2.5">
                    <Text className="font-medium text-primary">{actionLabel}</Text>
                  </Pressable>
                </ListItemTrailing>
              </ListItem>
            ))}
          </ListGroup>
        </>
      )}
    </View>
  );
}

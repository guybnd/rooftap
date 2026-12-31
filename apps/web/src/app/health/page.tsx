'use client';

// Health: checkups that come round, for you and your family, and beside them
// your own workouts (components/health/activity-tab.tsx). The checks' Hero is how
// many to book (H1); under it, what to book now, the visits booked and what can
// wait. A click opens the check, a right-click its row menu (Hearth §13.7). What
// the screen shows and changes comes from core (packages/core/src/modules/health/).
// Native twin: apps/mobile/src/app/(tabs)/health/index.tsx.
import { Suspense } from 'react';
import { pageReady, useActivityOn, useHealthPage, useHealthTab } from '@homeup/core';
import { ActivityTab } from '@/components/health/activity-tab';
import { CheckFormSheet } from '@/components/health/check-form-sheet';
import { CheckRow } from '@/components/health/check-row';
import { CheckSheet } from '@/components/health/check-sheet';
import { ModuleSettingsButton } from '@/components/module-settings-sheet';
import { EmptyState } from '@/components/ui/empty-state';
import { GroupLabel } from '@/components/ui/group-label';
import { HeartPulse, Plus } from '@/components/ui/icons';
import { ListGroup } from '@/components/ui/list-item';
import { OfflineNote } from '@/components/ui/offline-note';
import { PageHead } from '@/components/ui/page-head';
import { LoadingPage } from '@/components/ui/page-loading';
import { PickChip } from '@/components/ui/pick-chip';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useDataCache } from '@/lib/data-cache';
import { useWideLayout } from '@/lib/desktop-layout';
import { useOpenLink } from '@/lib/use-open-link';
import { cn } from '@/lib/utils';

// useSearchParams (in useOpenLink) needs a Suspense boundary for the static build.
export default function HealthPage() {
  return (
    <Suspense fallback={null}>
      <HealthScreen />
    </Suspense>
  );
}

function HealthScreen() {
  const { group, currentUserId, loading, memberProfiles, groupMembers, userSettings } = useDataCache();
  const page = useHealthPage({ groupId: group?.id, currentUserId, profiles: memberProfiles, groupMembers });
  const wide = useWideLayout();
  const { tab, setTab, tabs, openLink, openTab } = useHealthTab(useActivityOn(userSettings), page.openCheck);
  // A link from search, a file or a contact: ?open=<id>.
  useOpenLink('open', openLink);
  // Home's weekly goal: ?tab=activity.
  useOpenLink('tab', openTab);

  if (loading || !pageReady(page.loaded, page.checks)) return <LoadingPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;

  const switcher = tabs ? <SegmentedControl options={tabs} value={tab} onChange={setTab} ariaLabel="Health view" className="max-w-sm" /> : undefined;
  if (tab === 'activity') {
    return (
      <div className={cn('mx-auto p-4 pb-24 md:p-6', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
        <ActivityTab groupId={group.id} currentUserId={currentUserId} above={switcher} wide={wide} />
      </div>
    );
  }

  return (
    <div className={cn('mx-auto p-4 pb-24 md:p-6', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
      <PageHead
        layout="inline"
        className="mb-4"
        above={switcher}
        {...page.lede}
        actions={
          <>
            <OfflineNote />
            <ModuleSettingsButton moduleId="health" className="max-md:hidden" />
            <button type="button" onClick={page.addNew} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/80">
              <Plus className="h-4 w-4" />
              Add
            </button>
          </>
        }
      />
      {page.people.length > 0 && (
        <div role="radiogroup" aria-label="Whose checks" className="mb-3.5 flex flex-wrap gap-[7px]">
          {page.people.map((p) => (
            <PickChip key={p.key ?? 'all'} size="md" role="radio" on={page.person === p.key} label={p.label} onClick={() => page.setPerson(p.key)} />
          ))}
        </div>
      )}
      {page.checks.length === 0 ? (
        <EmptyState
          icon={HeartPulse}
          title="No checks yet"
          description="Add the dentist, an eye test or your yearly checkup, and get a reminder in time to book."
          action={{ label: 'Add a check', onClick: page.addNew, icon: <Plus className="h-4 w-4" /> }}
        />
      ) : (
        <div className={cn(wide && 'lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8')}>
          {page.groups.map((g, i) => (
            <section key={g.id}>
              <GroupLabel tone={g.id === 'now' ? 'now' : 'later'} className={cn('mb-[9px]', i > 0 && 'mt-4', wide && i === 1 && 'lg:mt-0')}>
                {g.label}
              </GroupLabel>
              <ListGroup>
                {g.checks.map((c) => (
                  <CheckRow key={c.id} check={c} today={page.today} viewer={page.viewer} faces={page.faces} onOpen={() => page.openCheck(c.id)} menu={() => page.rowMenu(c)} />
                ))}
              </ListGroup>
            </section>
          ))}
        </div>
      )}
      <CheckSheet groupId={group.id} page={page} />
      <CheckFormSheet form={page.form} />
    </div>
  );
}

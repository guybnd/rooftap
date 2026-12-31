// Health: checkups that come round, for you and your family. The Hero is how
// many to book (H1); under it, what to book now, the visits booked and what can
// wait. A tap opens the check, a long press its row menu (Hearth §13.7). What
// the screen shows and changes comes from core (packages/core/src/modules/health/).
// Web twin: apps/web/src/app/health/page.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { pageReady, useHealthPage } from '@homeup/core';
import { Button, EmptyState, GroupLabel, ListGroup, LoadingPage, OfflineNote, PageHead, PickChip, ScreenBackground, Text, useRowMenuSheet } from '@homeup/ui';
import { HeartPulse, Plus } from '@homeup/ui/src/icons';
import { NoGroupScreen } from '@/components/no-group-screen';
import { PageScroll } from '@/components/page-scroll';
import { CheckFormSheet } from '@/features/health/check-form-sheet';
import { CheckRow } from '@/features/health/check-row';
import { CheckSheet } from '@/features/health/check-sheet';
import { useDataCache } from '@/lib/data-cache';
import { useOpenLink } from '@/lib/use-open-link';

export default function HealthScreen() {
  const { group, currentUserId, loading, memberProfiles, groupMembers } = useDataCache();
  const page = useHealthPage({ groupId: group?.id, currentUserId, profiles: memberProfiles, groupMembers });
  const rowMenu = useRowMenuSheet();
  // A link from search, a file or a contact: ?open=<id>.
  useOpenLink('open', page.openCheck);

  if (loading || !pageReady(page.loaded, page.checks)) return <LoadingPage />;
  if (!group) return <NoGroupScreen />;

  return (
    <ScreenBackground>
      <PageScroll
        head={
          <PageHead
            title="Health"
            {...page.lede}
            actions={
              <>
                <OfflineNote />
                <Button size="sm" onPress={page.addNew}>
                  <Plus size={14} className="text-primary-foreground" />
                  <Text className="text-sm font-medium text-primary-foreground">Add</Text>
                </Button>
              </>
            }
          />
        }
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        {page.people.length > 0 && (
          <View accessibilityRole="radiogroup" accessibilityLabel="Whose checks" className="mb-3.5 flex-row flex-wrap gap-[7px]">
            {page.people.map((p) => (
              <PickChip key={p.key ?? 'all'} size="md" role="radio" on={page.person === p.key} label={p.label} onPress={() => page.setPerson(p.key)} />
            ))}
          </View>
        )}
        {page.checks.length === 0 ? (
          <EmptyState
            icon={HeartPulse}
            title="No checks yet"
            description="Add the dentist, an eye test or your yearly checkup, and get a reminder in time to book."
            action={{ label: 'Add a check', onPress: page.addNew, icon: <Plus size={14} className="text-primary-foreground" /> }}
          />
        ) : (
          page.groups.map((g, i) => (
            <View key={g.id}>
              <GroupLabel tone={g.id === 'now' ? 'now' : 'later'} className={i === 0 ? 'mb-[9px]' : 'mb-[9px] mt-4'}>
                {g.label}
              </GroupLabel>
              <ListGroup>
                {g.checks.map((c) => (
                  <CheckRow key={c.id} check={c} today={page.today} viewer={page.viewer} faces={page.faces} onOpen={() => page.openCheck(c.id)} onMenu={() => rowMenu.open(page.rowMenu(c))} />
                ))}
              </ListGroup>
            </View>
          ))
        )}
      </PageScroll>
      {rowMenu.sheet}
      <CheckSheet groupId={group.id} page={page} />
      <CheckFormSheet form={page.form} />
    </ScreenBackground>
  );
}

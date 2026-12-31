// One check in the Health list: its kind's tile, when it is due, how far it is
// through its interval, and whose it is. Web twin: apps/web/src/components/health/check-row.tsx.
import * as React from 'react';
import { HEALTH_ROW, healthKind, healthPersonKey, healthRowView, healthWear, type HealthCheck, type HealthViewer, type MemberProfiles } from '@homeup/core';
import { Avatar, LeadingTile, memoRow, ListItem, ListItemContent, ListItemLeading, ListItemTitle, ListItemTrailing, Text, WearBar } from '@homeup/ui';
import { HEALTH_ICONS } from './health-icons';

function CheckRowView({
  check,
  today,
  viewer,
  faces,
  onOpen,
  onMenu,
}: {
  check: HealthCheck;
  today: string;
  viewer: HealthViewer;
  faces: MemberProfiles;
  onOpen: () => void;
  onMenu: () => void;
}) {
  const { hue } = healthKind(check.kind);
  const v = healthRowView(check, today, viewer);
  const wear = healthWear(check, today);
  return (
    <ListItem accessibilityRole="button" onPress={onOpen} onLongPress={onMenu} className="min-h-16 items-center gap-3 px-[13px] py-[9px]">
      <ListItemLeading className="mt-0">
        <LeadingTile hue={hue} Icon={HEALTH_ICONS[healthKind(check.kind).id]} />
      </ListItemLeading>
      <ListItemContent>
        <ListItemTitle numberOfLines={1} className="text-[15px] font-semibold">
          {check.title}
        </ListItemTitle>
        <Text numberOfLines={1} className="text-[13px] text-muted-foreground">
          {v.before ? `${v.before} · ` : null}
          <Text className={v.late ? 'text-[13px] font-semibold text-warning' : 'text-[13px] text-muted-foreground'}>{v.when}</Text>
          {v.rest ? ` · ${v.rest}` : null}
        </Text>
        {wear && <WearBar wear={wear} hue={hue} heightPx={HEALTH_ROW.barPx} className="mt-1.5" />}
      </ListItemContent>
      <ListItemTrailing className="mt-0">
        <Avatar userId={healthPersonKey(check) || null} profiles={faces} size={HEALTH_ROW.facePx} />
      </ListItemTrailing>
    </ListItem>
  );
}

export const CheckRow = memoRow(CheckRowView);

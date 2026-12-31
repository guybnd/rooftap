'use client';

// One check in the Health list: its kind's tile, when it is due, how far it is
// through its interval, and whose it is. Phone twin: apps/mobile/src/features/health/check-row.tsx.
import { HEALTH_ROW, healthKind, healthPersonKey, healthRowView, healthWear, type HealthCheck, type HealthViewer, type MemberProfiles, type RowMenu } from '@homeup/core';
import { Avatar } from '@/app/setup/assignee-picker';
import { LeadingTile } from '@/components/ui/leading-tile';
import { ListItem, ListItemContent, ListItemLeading, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { useRowContextMenu } from '@/components/ui/row-context-menu';
import { WearBar } from '@/components/ui/wear-bar';
import { HEALTH_ICONS } from './health-icons';

export function CheckRow({
  check,
  today,
  viewer,
  faces,
  onOpen,
  menu,
}: {
  check: HealthCheck;
  today: string;
  viewer: HealthViewer;
  faces: MemberProfiles;
  onOpen: () => void;
  menu: () => RowMenu;
}) {
  const rowMenu = useRowContextMenu(menu);
  const { hue } = healthKind(check.kind);
  const v = healthRowView(check, today, viewer);
  const wear = healthWear(check, today);
  return (
    <ListItem asChild className="min-h-16 cursor-pointer items-center gap-3 px-[13px] py-[9px]">
      <button type="button" onClick={onOpen} onContextMenu={rowMenu.onContextMenu}>
        <ListItemLeading className="mt-0">
          <LeadingTile hue={hue} Icon={HEALTH_ICONS[healthKind(check.kind).id]} />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle className="text-[15px] font-semibold">{check.title}</ListItemTitle>
          <span className="block truncate text-[13px] text-muted-foreground">
            {v.before && `${v.before} · `}
            <span className={v.late ? 'font-semibold text-warning' : undefined}>{v.when}</span>
            {v.rest && ` · ${v.rest}`}
          </span>
          {wear && <WearBar wear={wear} hue={hue} heightPx={HEALTH_ROW.barPx} className="mt-1.5" />}
        </ListItemContent>
        <ListItemTrailing className="mt-0">
          <Avatar userId={healthPersonKey(check)} profiles={faces} size={HEALTH_ROW.facePx} />
        </ListItemTrailing>
        {rowMenu.menu}
      </button>
    </ListItem>
  );
}

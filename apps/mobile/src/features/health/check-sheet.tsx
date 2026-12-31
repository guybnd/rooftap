// One check on one sheet: when it is due, the clinic, the reminder, its files,
// Book and Done today. What it says and does comes from core (useHealthPage).
// Web twin: apps/web/src/components/health/check-sheet.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { flatRowActions, healthFilesSeen, healthKind, healthSheetView, useHealthBooking, type HealthPage } from '@homeup/core';
import {
  ActionMenu,
  BottomSheet,
  BottomSheetScrollView,
  Button,
  DatePicker,
  LeadingTile,
  PropertyGroup,
  PropertyIcon,
  PropertyRow,
  Switch,
  Text,
  TimePicker,
  type ActionMenuAnchor,
} from '@homeup/ui';
import { Bell, CalendarDays, Check, Ellipsis } from '@homeup/ui/src/icons';
import { ContactRow } from '@/components/contacts/contact-row';
import { FilesRow } from '@/components/documents/files-row';
import { HEALTH_ICONS } from './health-icons';

export function CheckSheet({ groupId, page }: { groupId: string | undefined; page: HealthPage }) {
  const { sheet, today, viewer } = page;
  const { check } = sheet;
  const booking = useHealthBooking(check, sheet.book);
  const [anchor, setAnchor] = React.useState<ActionMenuAnchor | null>(null);
  const dots = React.useRef<View>(null);
  // The check it showed stays drawn while the sheet slides away.
  const [last, setLast] = React.useState(check);
  if (check && check !== last) setLast(check);
  const shown = check ?? last;
  if (!shown) return null;
  const v = healthSheetView(shown, today, viewer);
  const menu = sheet.menu ? flatRowActions(sheet.menu) : [];
  return (
    <BottomSheet open={sheet.open} onOpenChange={(next) => !next && sheet.close()}>
      <BottomSheetScrollView contentContainerClassName="px-4 pb-5 pt-1" keyboardShouldPersistTaps="handled">
        <View className="mb-3 flex-row items-center gap-3">
          <LeadingTile hue={healthKind(shown.kind).hue} Icon={HEALTH_ICONS[healthKind(shown.kind).id]} />
          <View className="min-w-0 flex-1">
            <Text accessibilityRole="header" numberOfLines={2} className="font-heading text-[20px] leading-6 text-foreground">
              {shown.title}
            </Text>
            <Text className="text-[13.5px] text-muted-foreground">{v.sub}</Text>
          </View>
          <Pressable
            ref={dots}
            accessibilityRole="button"
            accessibilityLabel={`More for ${shown.title}`}
            hitSlop={12}
            onPress={() => dots.current?.measureInWindow((x, y, width, height) => setAnchor({ x, y, width, height }))}
          >
            <Ellipsis size={20} className="text-muted-foreground" />
          </Pressable>
        </View>

        <PropertyGroup well>
          <PropertyRow id="due" size="lg" leading={<PropertyIcon Icon={CalendarDays} bare />} label={v.due.title} sub={v.due.sub}>
            <DatePicker label="Due" value={shown.next_due ?? ''} onChange={(on) => sheet.setDue(on || null)} />
          </PropertyRow>
          <ContactRow groupId={groupId} entityType="health_check" entityId={shown.id} summary="Add the clinic" privateItem={shown.private} onNavigate={sheet.close} />
          <PropertyRow
            id="remind"
            size="lg"
            leading={<PropertyIcon Icon={Bell} bare />}
            label={v.remind}
            control={<Switch checked={shown.remind} onChange={sheet.setRemind} label={v.remind} />}
          />
        </PropertyGroup>

        <FilesRow
          groupId={groupId}
          entityType="health_check"
          entityId={shown.id}
          section={{ seenBy: (files) => healthFilesSeen(files, shown), upload: { justMe: shown.private, docType: 'medical' } }}
        />

        {booking.open && (
          <View className="mt-3.5 gap-2 rounded-2xl bg-muted/40 p-3">
            <DatePicker label="Visit" min={today} value={booking.day} onChange={booking.setDay} />
            {booking.time ? <TimePicker value={booking.time} onChange={booking.setTime} /> : null}
            <View className="flex-row flex-wrap justify-end gap-2">
              {booking.clear && (
                <Button variant="ghost" size="sm" onPress={booking.clear}>
                  Not booked
                </Button>
              )}
              <Button variant="ghost" size="sm" onPress={booking.time ? booking.dropTime : booking.addTime}>
                {booking.time ? 'No time' : 'Add the time'}
              </Button>
              <Button size="sm" onPress={booking.save}>
                Save
              </Button>
            </View>
          </View>
        )}
        <View className="mt-3.5 flex-row gap-2.5">
          <Button variant="secondary" className="h-11 flex-1" onPress={booking.toggle}>
            <CalendarDays size={16} className="text-secondary-foreground" />
            <Text className="text-sm font-semibold text-secondary-foreground">{v.book}</Text>
          </Button>
          <Button className="h-11 flex-1" onPress={sheet.done}>
            <Check size={16} className="text-primary-foreground" />
            <Text className="text-sm font-semibold text-primary-foreground">Done today</Text>
          </Button>
        </View>
      </BottomSheetScrollView>
      <ActionMenu
        anchor={anchor}
        onClose={() => setAnchor(null)}
        items={menu.map((a) => ({
          key: a.id,
          label: a.label,
          checked: a.checked,
          onPress: () => {
            setAnchor(null);
            a.run();
          },
        }))}
      />
    </BottomSheet>
  );
}

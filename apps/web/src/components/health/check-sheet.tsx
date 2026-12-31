'use client';

// One check on one sheet: when it is due, the clinic, the reminder, its files,
// Book and Done today. What it says and does comes from core (useHealthPage).
// Phone twin: apps/mobile/src/features/health/check-sheet.tsx.
import { useState } from 'react';
import { healthFilesSeen, healthKind, healthSheetView, useHealthBooking, type HealthPage } from '@homeup/core';
import { ContactRow } from '@/components/contacts/contact-row';
import { DatePicker } from '@/components/date-picker';
import { FilesRow } from '@/components/documents/files-row';
import { TimePicker } from '@/components/time-picker';
import { Button } from '@/components/ui/button';
import { CardSheet } from '@/components/ui/card-sheet';
import { Bell, CalendarDays, Check, Ellipsis } from '@/components/ui/icons';
import { PropertyGroup, PropertyIcon, PropertyRow } from '@/components/ui/item-sheet';
import { LeadingTile } from '@/components/ui/leading-tile';
import { useRowContextMenu } from '@/components/ui/row-context-menu';
import { Switch } from '@/components/ui/switch';
import { HEALTH_ICONS } from './health-icons';

export function CheckSheet({ groupId, page }: { groupId: string | undefined; page: HealthPage }) {
  const { sheet, today, viewer } = page;
  const { check } = sheet;
  const booking = useHealthBooking(check, sheet.book);
  const dots = useRowContextMenu(() => sheet.menu);
  // The check it showed stays drawn while the sheet slides away.
  const [last, setLast] = useState(check);
  if (check && check !== last) setLast(check);
  const shown = check ?? last;
  if (!shown) return null;
  const v = healthSheetView(shown, today, viewer);
  return (
    <CardSheet open={sheet.open} onOpenChange={(next) => !next && sheet.close()} className="max-h-[88vh] overflow-y-auto">
      <div className="px-4 pb-2 pt-3.5 sm:pt-[18px]">
        <div className="mb-3 flex items-center gap-3">
          <LeadingTile hue={healthKind(shown.kind).hue} Icon={HEALTH_ICONS[healthKind(shown.kind).id]} />
          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-[20px] leading-6 text-foreground">{shown.title}</h2>
            <p className="text-[13.5px] text-muted-foreground">{v.sub}</p>
          </div>
          <button
            type="button"
            aria-label={`More for ${shown.title}`}
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              dots.openAt(box.right, box.bottom);
            }}
            className="grid size-11 place-items-center text-muted-foreground hover:text-foreground"
          >
            <Ellipsis className="size-5" />
          </button>
        </div>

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
          <div className="mt-3.5 space-y-2 rounded-2xl bg-(--muted)/40 p-3">
            <DatePicker label="Visit" min={today} value={booking.day} onChange={booking.setDay} />
            {booking.time && <TimePicker value={booking.time} onChange={booking.setTime} />}
            <div className="flex flex-wrap justify-end gap-2">
              {booking.clear && (
                <Button type="button" variant="ghost" size="sm" onClick={booking.clear}>
                  Not booked
                </Button>
              )}
              <Button type="button" variant="ghost" size="sm" onClick={booking.time ? booking.dropTime : booking.addTime}>
                {booking.time ? 'No time' : 'Add the time'}
              </Button>
              <Button type="button" size="sm" onClick={booking.save}>
                Save
              </Button>
            </div>
          </div>
        )}
        <div className="mt-3.5 flex gap-2.5">
          <Button type="button" variant="outline" className="h-11 flex-1 font-semibold" onClick={booking.toggle}>
            <CalendarDays className="size-4" />
            {v.book}
          </Button>
          <Button type="button" className="h-11 flex-1 font-semibold" onClick={sheet.done}>
            <Check className="size-4" />
            Done today
          </Button>
        </div>
      </div>
      {dots.menu}
    </CardSheet>
  );
}

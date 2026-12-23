// HOUP-78: native port of apps/web/src/components/apartment-appointment.tsx
// — the compact viewing-appointment control embedded in the apartment detail
// screen (the standalone /appointments list screen is HOUP-81's separate
// scope and is untouched here). Shows the scheduled viewing's date/time plus
// a "mark as viewed" toggle when a booking exists, or a "Book Appointment"
// button when none does.
//
// What it knows and does is core useHomeViewing, the same as the web's.
//
// Hearth v2 pass (mirrors web): the booking is a neutral inset row reading
// "Tomorrow · 10:30 AM" (H6 relative day + 12-hour time; H2: coral is for
// controls, not for a date), tapping it edits; "Mark as viewed" is the verb
// beside it and its done state carries the success tint on the glyph.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { CalendarPlus, CheckCircle2, ChevronRight } from '@homeup/ui/src/icons';
import { Text, Button } from '@homeup/ui';
import {
  useHomeViewing,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { AppointmentModal } from '@/features/appointments/appointment-modal';

export function ApartmentAppointment({ apartmentId }: { apartmentId: string }) {
  const { group, currentUserId } = useDataCache();
  const { viewing, when, viewed, toggleViewed, sheet } = useHomeViewing({ groupId: group?.id, currentUserId, apartmentId });

  return (
    <>
      {viewing ? (
        <View className="gap-2">
          <Pressable
            onPress={sheet.show}
            accessibilityRole="button"
            accessibilityLabel={`Viewing ${when}. Edit`}
            className="min-h-[44px] flex-row items-center gap-2 rounded-2xl bg-muted/40 px-3.5 py-2 active:bg-muted/60"
          >
            <Text className="text-sm font-medium text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
              {when}
            </Text>
            <ChevronRight size={16} className="ml-auto text-muted-foreground" />
          </Pressable>
          <Button
            variant="outline"
            className="h-11 w-full"
            onPress={toggleViewed}
            accessibilityState={{ selected: viewed }}
          >
            <CheckCircle2 size={16} className={viewed ? 'text-success' : 'text-muted-foreground'} />
            <Text className="text-sm font-medium text-foreground">{viewed ? 'Viewed' : 'Mark as viewed'}</Text>
          </Button>
        </View>
      ) : (
        <Button variant="outline" className="h-11 w-full" onPress={sheet.show}>
          <CalendarPlus size={16} className="text-muted-foreground" />
          <Text className="text-sm font-medium text-foreground">Book a viewing</Text>
        </Button>
      )}

      {group && (
        <AppointmentModal key={sheet.key} open={sheet.open} appointment={viewing ?? undefined} apartmentId={apartmentId} onClose={sheet.close} onWrite={sheet.save} />
      )}
    </>
  );
}

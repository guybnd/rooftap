"use client";

import { CalendarPlus, CheckCircle2, ChevronRight } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { useDataCache } from "@/lib/data-cache";
import { useHomeViewing } from "@homeup/core";
import { cn } from "@/lib/utils";
import { AppointmentModal } from "@/components/appointment-modal";

export function ApartmentAppointment({ apartmentId }: { apartmentId: string }) {
  const { group, currentUserId } = useDataCache();
  const { viewing, when, viewed, toggleViewed, sheet } = useHomeViewing({ groupId: group?.id, currentUserId, apartmentId, exitMs: 0 });
  // This sits inside a card that is a link.
  const here = (run: () => void) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    run();
  };

  // Hearth v2 pass: the booking is a neutral inset row (H2: coral is for
  // controls, not for a date), tapping it edits; "Mark as viewed" sits beside
  // it as the one verb, and its done state carries the success tint.
  return (
    <>
      {viewing ? (
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <button
            type="button"
            onClick={here(sheet.show)}
            className="flex min-h-11 items-center gap-2 rounded-2xl bg-muted/40 px-3.5 py-2 text-left transition-colors hover:bg-muted/60"
          >
            <span className="text-sm font-medium tabular-nums">{when}</span>
            <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
          <Button
            variant="outline"
            className="h-11 rounded-xl px-3.5 text-sm font-medium"
            aria-pressed={viewed}
            onClick={here(toggleViewed)}
          >
            <CheckCircle2 className={cn("h-4 w-4 mr-1.5", viewed ? "text-success" : "text-muted-foreground")} />
            {viewed ? "Viewed" : "Mark as viewed"}
          </Button>
        </div>
      ) : (
        <Button
          variant="outline"
          className="h-11 w-full rounded-xl text-sm font-medium"
          onClick={here(sheet.show)}
        >
          <CalendarPlus className="h-4 w-4 mr-1.5 text-muted-foreground" />
          Book a viewing
        </Button>
      )}

      <AppointmentModal
        open={sheet.open}
        onOpenChange={(open) => !open && sheet.close()}
        appointment={viewing}
        apartmentId={apartmentId}
      />
    </>
  );
}

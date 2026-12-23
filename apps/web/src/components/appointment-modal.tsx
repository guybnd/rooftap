"use client";

// Booking or editing a viewing, in a dialog. Its fields and what it writes are
// core useViewingForm, the same as the calendar's booking dialog and the
// phone's sheet.

import { CalendarDays, Trash2, Download } from "@/components/ui/icons";
import { ViewingWhen } from "@/components/viewing-when";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useDataCache } from "@/lib/data-cache";
import { useViewingForm, VIEWING_MINUTES, VIEWING_STATUSES, type Appointment } from "@homeup/core";
import { downloadIcs } from "@/lib/ics";

interface AppointmentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment?: Appointment | null;
  apartmentId: string;
}

export function AppointmentModal({ open, onOpenChange, ...viewing }: AppointmentModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onClick={(e) => e.stopPropagation()} className="sm:max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto">
        {/* Mounted with the dialog's content, so each opening starts from the viewing as it is now. */}
        <AppointmentForm {...viewing} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function AppointmentForm({ appointment, apartmentId, onClose }: Pick<AppointmentModalProps, "appointment" | "apartmentId"> & { onClose: () => void }) {
  const { userSettings, group, currentUserId } = useDataCache();
  const form = useViewingForm({ groupId: group?.id, currentUserId, userSettings, appointment, apartmentId });
  const { home, agent, remove } = form;
  const address = home?.address || "Appointment";
  const close = (write: (() => void) | null) => {
    if (!write) return;
    write();
    onClose();
  };

  const handleExport = async () => {
    try {
      await downloadIcs(
        {
          summary: `Viewing: ${address}`,
          dtstart: form.when,
          location: [address, home?.suburb].filter(Boolean).join(", "),
          description: [form.notes, home?.listing_url].filter(Boolean).join("\n"),
        },
        address
      );
    } catch {}
  };

  return (
    <>
        <DialogHeader>
          <DialogTitle>{appointment ? "Edit Appointment" : "Book Appointment"}</DialogTitle>
          {address && (
            <p className="text-sm text-muted-foreground flex items-center gap-1.5 mt-1">
              <CalendarDays className="h-3.5 w-3.5" />
              {address}
              {home?.suburb && <span className="text-muted-foreground/60">({home.suburb})</span>}
            </p>
          )}
        </DialogHeader>
        <div className="grid gap-4 py-2">
          {agent && (
            <div className="flex items-center gap-2 text-sm bg-muted/50 rounded-lg p-2.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: agent.color }}
              />
              <span className="font-medium">{agent.name}</span>
              {agent.phone && (
                <span className="text-muted-foreground">{agent.phone}</span>
              )}
            </div>
          )}

          <ViewingWhen form={form} label="Date & Time" />

          <div className="grid gap-2">
            <label className="text-sm font-medium">Duration</label>
            <div className="flex rounded-lg border border-border overflow-hidden">
              {VIEWING_MINUTES.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => form.setMinutes(d)}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium transition-colors ${
                    form.minutes === d
                      ? "bg-primary text-primary-foreground"
                      : "bg-card hover:bg-muted"
                  }`}
                >
                  {d < 60 ? `${d}m` : "1hr"}
                </button>
              ))}
            </div>
          </div>
          {appointment && (
            <div className="grid gap-2">
              <label className="text-sm font-medium">Status</label>
              <div className="flex rounded-lg border border-border overflow-hidden">
                {VIEWING_STATUSES.map(({ value: s, label }) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => form.setStatus(s)}
                    className={`flex-1 px-3 py-1.5 text-xs font-medium transition-colors ${
                      form.status === s
                        ? s === "skipped" || s === "rebook" ? "bg-secondary text-secondary-foreground"
                          : s === "optional" ? "bg-warning text-warning-foreground"
                          : "bg-primary text-primary-foreground"
                        : "bg-card hover:bg-muted"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid gap-2">
            <label htmlFor="appt-notes" className="text-sm font-medium">
              Notes (Optional)
            </label>
            <Input
              id="appt-notes"
              placeholder="e.g. Bring tape measure"
              value={form.notes}
              onChange={(e) => form.setNotes(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter className="flex-row items-center justify-between sm:justify-between">
          <div className="flex gap-1">
            {remove && (
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive hover:bg-destructive/10"
                onClick={() => close(remove)}
              >
                <Trash2 className="h-4 w-4 mr-1.5" />
                Remove
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={handleExport}
              title="Add to Calendar"
            >
              <Download className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button onClick={() => close(form.submit())}>
              Save
            </Button>
          </div>
        </DialogFooter>
    </>
  );
}

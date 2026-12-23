"use client";

// Booking a viewing from a slot on the calendar: the day and time, the home
// and its agent. Its fields and what it writes are core useViewingForm, the
// same as AppointmentModal and the phone's sheet.

import { useMemo, useState } from "react";
import { Check, MapPin, Search, X } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ViewingWhen } from "@/components/viewing-when";
import { useDataCache } from "@/lib/data-cache";
import { filterApartments, useViewingForm, VIEWING_MINUTES, type Agent, type Apartment } from "@homeup/core";

interface BookViewingProps {
  /** The slot it was opened from. */
  at: Date | null;
  apartments: Apartment[];
  agents: Agent[];
  onClose: () => void;
}

export function BookViewingDialog({ open, ...form }: BookViewingProps & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && form.onClose()}>
      <DialogContent className="sm:max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Book viewing</DialogTitle>
        </DialogHeader>
        {/* Mounted with the dialog's content, so each opening starts empty. */}
        <BookViewingForm {...form} />
      </DialogContent>
    </Dialog>
  );
}

function BookViewingForm({ at, apartments, agents, onClose }: BookViewingProps) {
  const { group, currentUserId, userSettings } = useDataCache();
  const form = useViewingForm({ groupId: group?.id, currentUserId, userSettings, apartmentId: null, at });
  const { home, agent } = form;
  const [query, setQuery] = useState("");
  const found = useMemo(() => filterApartments(apartments, query), [apartments, query]);
  const book = () => {
    const write = form.submit();
    if (!write) return;
    write();
    onClose();
  };

  return (
    <>
      <div className="grid gap-4 py-2">
        <ViewingWhen form={form} label="Date and time" />

        <div className="grid gap-2">
          <label className="text-sm font-medium">Duration</label>
          <SegmentedControl
            ariaLabel="Duration"
            size="sm"
            value={String(form.minutes)}
            onChange={(v) => form.setMinutes(Number(v))}
            options={VIEWING_MINUTES.map((d) => ({ value: String(d), label: d < 60 ? `${d}m` : "1h" }))}
          />
        </div>

        <div className="grid gap-2">
          <label className="text-sm font-medium">Apartment</label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by address or suburb…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="max-h-48 overflow-y-auto border rounded-lg divide-y">
            {found.length === 0 ? (
              <div className="p-3 text-sm text-muted-foreground text-center">
                No apartments found
              </div>
            ) : (
              found.map((apt) => {
                const aptAgent = apt.agent_id
                  ? agents.find((a) => a.id === apt.agent_id)
                  : null;
                return (
                  <button
                    key={apt.id}
                    onClick={() => form.pickHome(apt.id)}
                    aria-pressed={home?.id === apt.id}
                    className={`w-full text-left p-2.5 hover:bg-muted/50 transition-colors flex items-start gap-2 ${
                      home?.id === apt.id ? "bg-muted" : ""
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">{apt.address}</div>
                      <div className="text-xs text-muted-foreground flex items-center gap-2">
                        {apt.suburb && <span>{apt.suburb}</span>}
                        {aptAgent && (
                          <span className="flex items-center gap-1">
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: aptAgent.color }}
                            />
                            {aptAgent.name}
                          </span>
                        )}
                      </div>
                    </div>
                    {home?.id === apt.id && <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Agent section */}
        {home && (
          <div className="grid gap-2">
            <label className="text-sm font-medium">
              Agent{agent ? " (from listing)" : ""}
            </label>
            {agent ? (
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
            ) : (
              <div className="grid gap-2">
                <Input
                  placeholder="Agent name"
                  value={form.agentName}
                  onChange={(e) => form.setAgentName(e.target.value)}
                  className="h-9 text-sm"
                />
                <Input
                  placeholder="Agent phone (optional)"
                  value={form.agentPhone}
                  onChange={(e) => form.setAgentPhone(e.target.value)}
                  className="h-9 text-sm"
                />
                {form.agentName.trim() && (
                  <p className="text-xs text-muted-foreground">
                    Agent will be saved to this listing and your settings
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="grid gap-2">
          <label className="text-sm font-medium">Notes (optional)</label>
          <Input
            placeholder="e.g. Bring tape measure"
            value={form.notes}
            onChange={(e) => form.setNotes(e.target.value)}
          />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={book} disabled={!form.canSave}>
          Book
        </Button>
      </DialogFooter>
    </>
  );
}

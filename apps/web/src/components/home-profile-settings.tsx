"use client";

import { DatePicker } from "@/components/date-picker";
import { createClient } from "@/lib/supabase/client";
import { useDataCache } from "@/lib/data-cache";
import { geocodeAddress } from "@/lib/gateways/maps";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormSection, FieldRow } from "@/components/ui/item-form-sheet";
import { SettingsPanel } from "@/components/settings-panel";
import { HomeIcon, LinkIcon, X } from "@/components/ui/icons";
import { useHomeProfile } from "@homeup/core";

export function HomeProfileSettings() {
  const { group, refresh } = useDataCache();
  const profile = useHomeProfile({ group, getClient: createClient, geocode: geocodeAddress, refresh });
  const { form, set, saving } = profile;

  if (!group) return null;

  return (
    <SettingsPanel icon={HomeIcon} title="Home profile">
      <FormSection>
        <FieldRow label="Address" hint="Used for distances and technician bookings">
          <Input
            value={form.address}
            onChange={(e) => set({ address: e.target.value })}
            placeholder="123 Main Street, Bondi NSW 2026"
            disabled={saving}
          />
        </FieldRow>

        {/* The move-in date is the switch for the whole moving feature, so
            the hint states what is true now and what changes if you edit it,
            rather than naming the templates it happens to feed. Reflects the
            unsaved value so the consequence updates as you pick a date. */}
        <FieldRow label="Move-in date" hint={profile.movingHint}>
          <fieldset disabled={saving} className={saving ? "min-w-0 pointer-events-none opacity-60" : "min-w-0"}>
            <DatePicker value={form.moveInDate} onChange={(v) => set({ moveInDate: v })} emptyLabel="No move-in date" />
          </fieldset>
        </FieldRow>

        {/* The lease end date marks the home as rented, like the move-in
            date switches on moving. The caption carries the time left and
            when the Tasks reminder lands (only while Tasks is on). */}
        <FieldRow
          label="Lease ends"
          hint={profile.leaseHint}
        >
          <fieldset disabled={saving} className={saving ? "min-w-0 pointer-events-none opacity-60" : "min-w-0"}>
            <DatePicker value={form.leaseEndDate} onChange={(v) => set({ leaseEndDate: v })} emptyLabel="Not rented" />
          </fieldset>
        </FieldRow>

        {form.leaseEndDate && (
          <FieldRow label="Notice period" htmlFor="lease-notice" hint="How long before the end you have to renew or give notice">
            <div className="flex items-center gap-2">
              <Input
                id="lease-notice"
                type="number"
                inputMode="numeric"
                placeholder="30"
                value={form.noticeDays}
                onChange={(e) => set({ noticeDays: e.target.value })}
                min={0}
                max={730}
                disabled={saving}
                className="h-9 w-24 tabular-nums"
              />
              <span className="text-sm text-muted-foreground">days</span>
            </div>
          </FieldRow>
        )}

        {group.chosen_apartment_id && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <LinkIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <span className="text-sm text-foreground">Linked to a listing</span>
                <p className="text-xs text-muted-foreground">Unlinking keeps the profile as it is</p>
              </div>
            </div>
            <Button
              size="icon"
              variant="ghost"
              onClick={profile.unlinkListing}
              disabled={saving}
              aria-label="Unlink listing"
              className="shrink-0 text-muted-foreground hover:text-destructive"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}
      </FormSection>

      {profile.changed && (
        <Button onClick={profile.save} disabled={saving} size="lg" className="px-4">
          {saving ? "Saving…" : "Save"}
        </Button>
      )}
    </SettingsPanel>
  );
}

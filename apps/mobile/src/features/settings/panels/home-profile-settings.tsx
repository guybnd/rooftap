// HOUP-84: native port of apps/web/src/components/home-profile-settings.tsx.
// HOUP-149 added a native geocode path: an address edit re-resolves
// home_lat/home_lng via the server-side proxy in @/lib/geocode-api
// (geocodeAddress), which keeps the Mapbox token out of the mobile bundle.
// A failed/offline lookup normalizes to null, matching the prior
// clear-rather-than-keep-stale-coords behavior. Unchanged address keeps its
// existing coordinate pair. Writes go straight to the `groups` table via the
// same getCurrentSupabaseClient() pattern as this ticket's other settings
// panels.
import * as React from 'react';
import { View } from 'react-native';
import { Home as HomeIcon, Link as LinkIcon, X } from '@homeup/ui/src/icons';
import { Text, Button, DatePicker, FieldRow, FormSection, Input } from '@homeup/ui';
import { SettingsPanel } from './settings-panel';
import { addDaysISO, todayISO, useHomeProfile } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { geocodeAddress } from '@/lib/geocode-api';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';

export function HomeProfileSettings() {
  const { group, refresh } = useDataCache();
  const profile = useHomeProfile({ group, getClient: getCurrentSupabaseClient, geocode: geocodeAddress, refresh });
  const { form, set, saving } = profile;

  if (!group) return null;

  return (
    <SettingsPanel icon={HomeIcon} title="Home profile">
      <FormSection>
        <FieldRow label="Address" hint="Used for distances and technician bookings">
          <Input
            value={form.address}
            onChangeText={(address) => set({ address })}
            placeholder="123 Main Street, Bondi NSW 2026"
            editable={!saving}
          />
        </FieldRow>

        {/* The move-in date is the switch for the whole moving feature, so
            the hint states what is true now and what changes if you edit it,
            rather than naming the templates it happens to feed. Reflects the
            unsaved value so the consequence updates as you pick a date. */}
        <FieldRow label="Move-in date" hint={profile.movingHint}>
          <DatePicker value={form.moveInDate} onChange={(moveInDate) => set({ moveInDate })} />
        </FieldRow>

        {/* The lease end date marks the home as rented, like the move-in
            date switches on moving. The caption carries the time left and
            when the Tasks reminder lands (only while Tasks is on). The
            spinner only appears once you say you rent, seeded a year out. */}
        <FieldRow
          label="Lease ends"
          hint={profile.leaseHint}
        >
          {form.leaseEndDate ? (
            <View className="gap-1">
              <DatePicker value={form.leaseEndDate} onChange={(leaseEndDate) => set({ leaseEndDate })} />
              <Button
                size="sm"
                variant="ghost"
                onPress={() => set({ leaseEndDate: '' })}
                disabled={saving}
                className="self-center"
              >
                Not renting
              </Button>
            </View>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onPress={() => set({ leaseEndDate: addDaysISO(todayISO(), 365) })}
              disabled={saving}
              className="self-start"
            >
              Set lease end date
            </Button>
          )}
        </FieldRow>

        {form.leaseEndDate ? (
          <FieldRow label="Notice period" hint="How long before the end you have to renew or give notice">
            <View className="flex-row items-center gap-2">
              <Input
                value={form.noticeDays}
                onChangeText={(noticeDays) => set({ noticeDays })}
                keyboardType="number-pad"
                placeholder="30"
                editable={!saving}
                className="w-24"
              />
              <Text className="text-sm text-muted-foreground">days</Text>
            </View>
          </FieldRow>
        ) : null}

        {group.chosen_apartment_id && (
          <View className="flex-row items-center justify-between gap-2">
            <View className="min-w-0 flex-1 flex-row items-center gap-2">
              <LinkIcon size={14} className="shrink-0 text-muted-foreground" />
              <View className="min-w-0 flex-1">
                <Text className="text-sm text-foreground">Linked to a listing</Text>
                <Text className="text-caption text-muted-foreground">Unlinking keeps the profile as it is</Text>
              </View>
            </View>
            <Button
              size="icon-sm"
              variant="ghost"
              onPress={profile.unlinkListing}
              disabled={saving}
              accessibilityLabel="Unlink listing"
              className="shrink-0"
            >
              <X size={16} className="text-muted-foreground" />
            </Button>
          </View>
        )}
      </FormSection>

      {profile.changed && (
        <Button onPress={profile.save} disabled={saving} size="sm" className="self-start px-4">
          {saving ? 'Saving…' : 'Save'}
        </Button>
      )}
    </SettingsPanel>
  );
}

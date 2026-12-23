'use client';

// Settings > Home profile, for both apps: the address, the move-in date and
// the lease, saved together with one press.

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { appToast } from './app-toast';
import { OWNER_ONLY_ERROR, updateHomeProfile } from './data/group-admin';
import { describeLease, parseNoticeDays, syncLeaseReminder, type LeaseTerms } from './lease';
import { useModules } from './modules-store';
import { describeMovingPhase } from './modules/household/moving-tasks';
import { reportError } from './report';
import type { Group } from './types';

interface HomeProfileForm {
  address: string;
  moveInDate: string;
  leaseEndDate: string;
  noticeDays: string;
}

export function useHomeProfile({
  group,
  getClient,
  geocode,
  refresh,
}: {
  group: Group | null | undefined;
  getClient: () => SupabaseClient;
  /** Where an address is; null when nothing finds it. */
  geocode: (address: string) => Promise<{ lat: number; lng: number } | null>;
  refresh: () => unknown;
}) {
  const modules = useModules();
  const saved = (): HomeProfileForm => ({
    address: group?.home_address ?? '',
    moveInDate: group?.home_move_in_date ?? '',
    leaseEndDate: group?.lease_end_date ?? '',
    noticeDays: group?.lease_notice_days?.toString() ?? '',
  });
  const [form, setForm] = useState(saved);
  const [changed, setChanged] = useState(false);
  const [saving, setSaving] = useState(false);
  /** The household whose lease reminder is behind its saved lease, and the lease the reminder was last made from. */
  const [behind, setBehind] = useState<{ home: string; was: LeaseTerms } | null>(null);
  useEffect(() => {
    setForm(saved());
    setChanged(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group?.home_address, group?.home_move_in_date, group?.lease_end_date, group?.lease_notice_days]);

  const address = form.address.trim();
  const leaseEndDate = form.leaseEndDate || null;
  const notice = form.noticeDays.trim() ? parseNoticeDays(form.noticeDays) : null;

  const run = async (work: (client: SupabaseClient, group: Group) => Promise<void>, failed: string) => {
    if (!group) return;
    setSaving(true);
    try {
      await work(getClient(), group);
    } catch (error) {
      reportError('Saving the home profile failed:', error);
      appToast.error((error as Error | null)?.message === OWNER_ONLY_ERROR ? OWNER_ONLY_ERROR : failed);
    } finally {
      setSaving(false);
    }
  };

  return {
    form,
    set: (patch: Partial<HomeProfileForm>) => {
      setForm((f) => ({ ...f, ...patch }));
      setChanged(true);
    },
    /** Something to save. Also after the reminder failed, so Save stays there to try again. */
    changed: changed || (!!group && behind?.home === group.id),
    saving,
    /** What the move-in date means, for the date as picked. */
    movingHint: describeMovingPhase(form.moveInDate || null),
    /** The time left on the lease, and its reminder while Tasks is on. */
    leaseHint: describeLease({ leaseEndDate, noticeDays: parseNoticeDays(form.noticeDays) }, { tasksOn: modules.isEnabled('household') }),
    save: () => {
      if (form.noticeDays.trim() && notice === null) {
        appToast.error('Notice period must be a whole number of days, up to 730');
        return Promise.resolve();
      }
      return run(async (client, home) => {
        // Another address gets its own place on the map, or none. The same one keeps its place.
        const moved = address !== (home.home_address ?? '');
        const at = moved ? (address ? await geocode(address) : null) : { lat: home.home_lat, lng: home.home_lng };
        const error = await updateHomeProfile(client, home.id, {
          home_address: address || null,
          home_lat: at?.lat ?? null,
          home_lng: at?.lng ?? null,
          home_move_in_date: form.moveInDate || null,
          lease_end_date: leaseEndDate,
          lease_notice_days: notice,
        });
        if (error) throw error;
        // The lease reminder follows the lease (syncLeaseReminder). After a failed
        // sync the next save still compares with the lease it was last made from.
        const was = behind?.home === home.id ? behind.was : { leaseEndDate: home.lease_end_date ?? null, noticeDays: home.lease_notice_days ?? null };
        let reminded = true;
        try {
          await syncLeaseReminder(client, {
            groupId: home.id,
            terms: { leaseEndDate, noticeDays: notice },
            was,
          });
        } catch (failure) {
          reportError('Syncing the lease reminder failed:', failure);
          reminded = false;
        }
        await refresh();
        setChanged(false);
        setBehind(reminded ? null : { home: home.id, was });
        if (reminded) appToast.success('Home profile saved');
        else appToast.error("Saved, but the lease reminder didn't update. Save again to retry");
      }, "Couldn't save. Try again");
    },
    unlinkListing: () =>
      run(async (client, home) => {
        const error = await updateHomeProfile(client, home.id, { chosen_apartment_id: null });
        if (error) throw error;
        await refresh();
        appToast.success('Listing unlinked');
      }, "Couldn't unlink the listing. Try again"),
  };
}

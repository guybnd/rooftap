'use client';

// The welcome flow (first-run.ts, Guy's pick on 2026-12-06), shared by the web
// and phone screens: the owner of a new household names it, picks its tiles,
// says where it is and invites the people they live with, then sees what to
// try first. Each app passes how it reaches the server (getJson), where the
// device is (locate) and its own refresh; the steps and every save live here.
//
// Saves happen as each step is left, so closing halfway keeps what was done:
// the name on Home, the address on Where. The tiles are saved last, when
// Invite is left or the flow is skipped, because saving them ends
// needsModulePicker and so the flow; until then it opens again next time.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Group } from './types';
import { useModulePicker, saveModuleChoices, type UseModulePicker } from './modules-store';
import {
  WELCOME_STEPS,
  WELCOME_COPY,
  deviceCountry,
  homePlaceQuery,
  isPlaceholderHomeName,
  readHomePlace,
  suggestedHomeName,
  type HomePlace,
} from './first-run';
import { renameGroup, setGroupRegion, setHomePlace } from './data/group-admin';
import { DEFAULT_REGION, currencyForCountry } from './region';
import { countryName } from './modules/insurance/insurance';
import { fetchInviteLink, inviteUrl } from './data/household-invites';
import { firstWeekSteps, type FirstWeekStep } from './first-week';
import { isFeatureEnabled } from './module-features';

/** A GET to the household's server: null when it could not be reached. json is undefined when the body isn't JSON (an older server without the route). */
export type WelcomeGetJson = (path: string) => Promise<{ ok: boolean; status: number; json: unknown } | null>;

export interface WelcomeFlowInput {
  supabase: SupabaseClient | null;
  group: Pick<Group, 'id' | 'name' | 'home_address' | 'region'> | null;
  isOwner: boolean;
  pendingInvitations: number;
  userId: string | null;
  /** The person's display name, for the greeting and the suggested home name. */
  personName: string | null;
  memberCount: number;
  platform: 'web' | 'phone';
  /** Where invite links point (the web origin or the phone's server); null while unknown. */
  inviteOrigin: string | null;
  getJson: WelcomeGetJson;
  /** Where the device is, asking for permission once; null when it can't tell. */
  locate: () => Promise<{ lat: number; lng: number } | null>;
  /** Reload the household so its new name and address show. */
  refresh: () => void;
  /** A save failed: show it as a toast. */
  onError: (message: string) => void;
}

export interface WelcomeFlow extends UseModulePicker {
  /** 1-based number of the step on screen; 0 on Ready. */
  stepNumber: number;
  stepCount: number;
  personFirstName: string | null;
  homeName: string;
  setHomeName: (name: string) => void;
  address: string;
  setAddress: (address: string) => void;
  /** Why the address can't be used, under the field; null when fine. */
  addressNote: string | null;
  /** Which country's shops, holidays and money the home starts with, said on the Where step. */
  countryNote: string;
  locating: boolean;
  /** Fill the address from where the device is. */
  useHere: () => Promise<void>;
  /** A save is running: the primary button waits. */
  busy: boolean;
  /** The household's invite link once loaded; null when there is none (an older server or not allowed). */
  inviteLink: string | null;
  /** The invite link was shared or copied: Ready leaves out the invite step. */
  markShared: () => void;
  /** Go on without saving this step (Not now on Where). */
  pass: () => void;
  /** Save this step and go on. */
  advance: () => Promise<void>;
  /** Leave the flow now: keeps a real name and the ticked tiles, and skips the rest. */
  skip: () => Promise<void>;
  /** Close Ready and go to Home. */
  finish: () => void;
  /** What to try first, on Ready: the First week steps for the ticked tiles. */
  readySteps: FirstWeekStep[];
}

export function useWelcomeFlow(input: WelcomeFlowInput): WelcomeFlow {
  const picker = useModulePicker({ isOwner: input.isOwner, pendingInvitations: input.pendingInvitations });
  const { group, supabase } = input;
  const personFirstName = useMemo(() => {
    const raw = (input.personName ?? '').trim();
    return raw && !raw.includes('@') ? raw.split(/\s+/)[0] : null;
  }, [input.personName]);
  const startName = group ? (isPlaceholderHomeName(group.name) ? suggestedHomeName(input.personName) : group.name) : '';
  const [homeName, setHomeName] = useState<string | null>(null);
  const [address, setAddressState] = useState<string | null>(null);
  const [place, setPlace] = useState<HomePlace | null>(null);
  const [addressNote, setAddressNote] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [shared, setShared] = useState(false);

  const name = (homeName ?? startName).trim();
  const addressValue = address ?? group?.home_address ?? '';

  // Every home is made with the default region. Until an address or a person says otherwise, the device's country is a better start.
  const [here] = useState(() => deviceCountry());
  const [regionSaved, setRegionSaved] = useState<string | null>(null);
  const region = regionSaved ?? group?.region ?? DEFAULT_REGION;
  // An address given here settles it: the household as this screen was handed it does not know that address yet.
  const placed = useRef(false);
  const guess = here && here !== region && region === DEFAULT_REGION && !group?.home_address ? here : null;
  const startsIn = place?.country ?? guess ?? region;

  // The invite link is made the first time Invite shows, not before.
  const onInvite = picker.open && picker.step === 'invite';
  useEffect(() => {
    if (!onInvite || token || !supabase || !group) return;
    let live = true;
    fetchInviteLink(supabase, group.id).then((l) => {
      if (live && l) setToken(l.token);
    });
    return () => {
      live = false;
    };
  }, [onInvite, token, supabase, group]);

  const saveName = async (): Promise<boolean> => {
    if (!supabase || !group) return false;
    const next = name || suggestedHomeName(input.personName);
    if (next === group.name) return true;
    const error = await renameGroup(supabase, group.id, next);
    if (error) {
      input.onError("Couldn't save the name. Try again.");
      return false;
    }
    return true;
  };

  const findPlace = async (path: string): Promise<HomePlace | null | 'old-server'> => {
    const res = await input.getJson(path);
    if (!res) return null;
    if (res.json === undefined) return 'old-server';
    return res.ok ? readHomePlace(res.json) : null;
  };

  /** With no address to go by, the home starts in the device's country, and its money with it. */
  const saveCountry = async (): Promise<void> => {
    if (!supabase || !group || !guess || placed.current) return;
    if (await setGroupRegion(supabase, group.id, guess)) input.onError("Couldn't save your country. You can set it in Settings.");
    else setRegionSaved(guess);
  };

  const saveWhere = async (): Promise<boolean> => {
    if (!supabase || !group) return false;
    const typed = addressValue.trim();
    if (!typed) {
      await saveCountry();
      return true;
    }
    let found = place && place.label === typed ? place : null;
    if (!found) {
      const answer = await findPlace(homePlaceQuery({ q: typed, country: here }));
      if (answer === 'old-server') {
        // A server from before this flow: keep the words, without a point.
        const error = await setHomePlace(supabase, group.id, { address: typed, lat: null, lng: null });
        if (error) input.onError("Couldn't save the address. Try again.");
        else await saveCountry();
        return !error;
      }
      if (!answer) {
        setAddressNote(WELCOME_COPY.whereNotFound);
        return false;
      }
      found = answer;
    }
    const error = await setHomePlace(supabase, group.id, {
      address: found.label || typed,
      lat: found.lat,
      lng: found.lng,
      region: found.country,
    });
    if (error) {
      input.onError("Couldn't save the address. Try again.");
      return false;
    }
    placed.current = true;
    if (found.country) setRegionSaved(found.country);
    return true;
  };

  const saveTiles = async (): Promise<boolean> => {
    if (!supabase || !group) return false;
    const error = await saveModuleChoices(supabase, group.id, picker.chosen, input.userId);
    if (error) {
      input.onError("Couldn't save your tiles. Try again.");
      return false;
    }
    return true;
  };

  const advance = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const step = picker.step;
      if (step === 'home' && !(await saveName())) return;
      if (step === 'where' && !(await saveWhere())) return;
      if (step === 'invite') {
        if (!(await saveTiles())) return;
        input.refresh();
      }
      picker.next();
    } finally {
      setBusy(false);
    }
  };

  const skip = async () => {
    if (busy) return;
    // Gone for this session even if a save fails offline; the tiles left
    // unsaved bring the flow back next time.
    picker.dismiss();
    if (picker.step === 'home' || (group && isPlaceholderHomeName(group.name))) await saveName();
    await Promise.all([saveTiles(), saveCountry()]);
    input.refresh();
  };

  const useHere = async () => {
    setLocating(true);
    setAddressNote(null);
    try {
      const here = await input.locate();
      if (!here) {
        setAddressNote("Couldn't tell where you are. Type the address instead.");
        return;
      }
      const answer = await findPlace(homePlaceQuery(here));
      if (!answer || answer === 'old-server') {
        setAddressNote("Couldn't find an address here. Type it instead.");
        return;
      }
      setPlace(answer);
      setAddressState(answer.label);
    } finally {
      setLocating(false);
    }
  };

  const readySteps = useMemo(
    () =>
      firstWeekSteps({
        platform: input.platform,
        dinnerOn: isFeatureEnabled('hub.meals', picker.chosen),
        billOn: isFeatureEnabled('capture.cost', picker.chosen),
        dinnerPlanned: false,
        hasCost: false,
        memberCount: input.memberCount,
        tapped: new Set(shared ? ['invite'] : []),
      }).filter((s) => !s.done && s.href),
    [input.platform, input.memberCount, picker.chosen, shared]
  );

  const index = WELCOME_STEPS.indexOf(picker.step as (typeof WELCOME_STEPS)[number]);

  return {
    ...picker,
    stepNumber: index + 1,
    stepCount: WELCOME_STEPS.length,
    personFirstName,
    homeName: homeName ?? startName,
    setHomeName,
    address: addressValue,
    setAddress: (a) => {
      setAddressState(a);
      setAddressNote(null);
    },
    addressNote,
    locating,
    useHere,
    busy,
    inviteLink: token && input.inviteOrigin ? inviteUrl(input.inviteOrigin, token) : null,
    markShared: () => setShared(true),
    pass: () => {
      setAddressNote(null);
      void saveCountry();
      picker.next();
    },
    countryNote: WELCOME_COPY.whereCountry(countryName(startsIn), currencyForCountry(startsIn)),
    advance,
    skip,
    finish: picker.dismiss,
    readySteps,
  };
}

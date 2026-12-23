'use client';

// The rough 1 to 10 star rating of a home, for both apps: your own stars, the
// average and what the others gave.

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { appToast } from '../../app-toast';
import type { MemberProfiles } from '../../household-people';
import { reportError } from '../../report';
import type { ApartmentPreliminaryScore } from '../../types';
import { setPreliminaryScore } from './listing-data';

/** Good, middling or poor: the hue of a score's number and star. */
export function scoreToneClass(score: number): string {
  if (score >= 8) return 'text-success';
  if (score >= 5) return 'text-warning';
  return 'text-destructive';
}

/** "7" or "7.5". */
export function averageScoreText(average: number): string {
  return average % 1 === 0 ? average.toFixed(0) : average.toFixed(1);
}

export function useMyPreliminaryScore({
  apartmentId,
  scores,
  currentUserId,
  getClient,
  refresh,
}: {
  apartmentId: string;
  scores: readonly ApartmentPreliminaryScore[];
  currentUserId: string | null | undefined;
  getClient: () => SupabaseClient;
  refresh: () => unknown;
}) {
  // The stars show the new rating while it saves; undefined shows the saved one.
  const [picked, setPicked] = useState<number | null | undefined>(undefined);
  const mine = scores.find((s) => s.user_id === currentUserId);
  return {
    value: picked === undefined ? (mine?.score ?? null) : picked,
    saving: picked !== undefined,
    /** null takes the rating away. */
    rate: async (score: number | null) => {
      setPicked(score);
      try {
        const error = await setPreliminaryScore(getClient(), apartmentId, mine, score);
        if (error) throw error;
        await refresh();
      } catch (error) {
        reportError('Saving a rating failed:', error);
        appToast.error("Couldn't save your rating. Try again");
      } finally {
        setPicked(undefined);
      }
    },
  };
}

export interface OtherScoreRow {
  id: string;
  name: string;
  avatar: string | null;
  score: number;
}

/** The average of all ratings (null with none), and the other people's. */
export function preliminaryScoreSummary(scores: readonly ApartmentPreliminaryScore[], currentUserId: string | null | undefined, profiles: MemberProfiles): { average: number | null; others: OtherScoreRow[] } {
  return {
    average: scores.length ? scores.reduce((sum, s) => sum + s.score, 0) / scores.length : null,
    others: scores
      .filter((s) => s.user_id !== currentUserId)
      .map((s) => {
        const p = profiles[s.user_id];
        return { id: s.id, name: p?.name || p?.email?.split('@')[0] || 'Member', avatar: p?.avatar ?? null, score: s.score };
      }),
  };
}

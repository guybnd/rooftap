'use client';

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { acceptInvitation, fetchMovePlan, joinWords, type JoinChoice, type MoveAnswer } from './household-invites';
import { useServerRead } from './use-server-read';

/** The accept dialog's words and its one action, the same on web and phone. */
export function useAcceptInvitation(
  supabase: SupabaseClient,
  invitation: { id: string; group_name?: string | null },
  currentGroupId: string | null | undefined
): {
  target: string;
  lede: string;
  choices: JoinChoice[];
  /** Still reading what the home has in it, or joining. */
  busy: boolean;
  accept: (keep: boolean) => Promise<boolean>;
} {
  const [joining, setJoining] = useState(false);
  const plan = useServerRead<MoveAnswer>('household.movePlan', currentGroupId ?? 'none', () => fetchMovePlan(supabase, invitation.id), { variant: invitation.id });
  const target = invitation.group_name || 'the new home';
  const accept = async (keep: boolean) => {
    setJoining(true);
    try {
      return await acceptInvitation(supabase, invitation.id, keep);
    } finally {
      setJoining(false);
    }
  };
  return { target, ...joinWords(plan.data, target), busy: joining || plan.loading, accept };
}

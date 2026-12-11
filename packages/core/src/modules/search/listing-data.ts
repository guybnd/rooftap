// HOUP-908: home search reads and writes that screens used to run by hand.
// Web and phone call these, so neither queries the tables itself.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Agent, Apartment, ApartmentPreliminaryScore } from '../../types';

/**
 * Sets, changes or clears the viewer's own first-look score for an
 * apartment. `myScore` is the viewer's current score row, if any.
 */
export async function setPreliminaryScore(
  supabase: SupabaseClient,
  apartmentId: string,
  myScore: Pick<ApartmentPreliminaryScore, 'id'> | undefined,
  score: number | null,
): Promise<void> {
  if (score === null && myScore) {
    await supabase.from('apartment_preliminary_scores').delete().eq('id', myScore.id);
  } else if (score !== null && myScore) {
    await supabase
      .from('apartment_preliminary_scores')
      .update({ score, updated_at: new Date().toISOString() })
      .eq('id', myScore.id);
  } else if (score !== null) {
    await supabase.from('apartment_preliminary_scores').insert({ apartment_id: apartmentId, score });
  }
}

/**
 * Waits until a home saved through sync has reached the server (its photos
 * need the row there first). Tries `tries` times, `delayMs` apart. Returns
 * whether it arrived.
 */
export async function waitForApartmentOnServer(
  supabase: SupabaseClient,
  apartmentId: string,
  tries = 20,
  delayMs = 250,
): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    const { data } = await supabase.from('apartments').select('id').eq('id', apartmentId).maybeSingle();
    if (data) return true;
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return false;
}

/** Adds an agent straight on the server. Returns the new row, or null when it failed. */
export async function insertAgent(
  supabase: SupabaseClient,
  agent: { group_id: string; name: string; phone: string | null; color: string },
): Promise<Agent | null> {
  const { data } = await supabase.from('agents').insert(agent).select().single();
  return (data as Agent | null) ?? null;
}

/** Adds an apartment straight on the server. Returns the row, or the error. */
export async function insertApartment(
  supabase: SupabaseClient,
  apartment: Partial<Apartment> & { group_id: string; address: string },
): Promise<{ data: Apartment | null; error: { message: string } | null }> {
  const { data, error } = await supabase.from('apartments').insert(apartment).select().single();
  return { data: (data as Apartment | null) ?? null, error };
}

/** Saves an apartment's map position. */
export async function setApartmentCoords(supabase: SupabaseClient, apartmentId: string, coords: { lat: number; lng: number }): Promise<void> {
  await supabase.from('apartments').update({ lat: coords.lat, lng: coords.lng }).eq('id', apartmentId);
}

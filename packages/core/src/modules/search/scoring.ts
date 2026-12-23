import type { Apartment, ApartmentScore, ApartmentWithScore, ChecklistItem, ChecklistResponse } from '../../types';

/**
 * A listing's score from its answers. Null when nothing answered counts: no
 * answers yet, only a No to a bonus question, or only questions since deleted.
 */
export function calculateScore(
  items: ChecklistItem[],
  responses: Record<string, boolean | null>
): ApartmentScore | null {
  const dealbreakers = items
    .filter((i) => i.is_dealbreaker && responses[i.id] === false)
    .map((i) => i.id);

  if (dealbreakers.length > 0) {
    return { total: 0, percentage: 0, dealbreakers };
  }

  const answered = items.filter((i) => responses[i.id] !== null && responses[i.id] !== undefined);

  // Bonus items only count toward the score when answered true.
  // Required items count toward maxScore whenever answered (true or false).
  const scored = answered.filter((i) => !i.is_bonus || responses[i.id] === true);

  const maxScore = scored.reduce((sum, i) => sum + i.weight, 0);
  if (maxScore <= 0) return null;
  const actualScore = scored
    .filter((i) => responses[i.id] === true)
    .reduce((sum, i) => sum + i.weight, 0);

  return {
    total: actualScore,
    percentage: Math.round((actualScore / maxScore) * 100),
    dealbreakers: [],
  };
}

/** Each listing with its checklist score, or null while its answers don't make one. */
export function scoreApartments(
  apartments: Apartment[],
  checklistItems: ChecklistItem[],
  responses: ChecklistResponse[]
): ApartmentWithScore[] {
  const responsesByApartment = new Map<string, Record<string, boolean | null>>();
  for (const r of responses) {
    if (!responsesByApartment.has(r.apartment_id)) responsesByApartment.set(r.apartment_id, {});
    responsesByApartment.get(r.apartment_id)![r.checklist_item_id] = r.value;
  }
  return apartments.map((apt) => ({ ...apt, score: calculateScore(checklistItems, responsesByApartment.get(apt.id) ?? {}) }));
}

// What the web and phone screens of home search share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import { formatRelativeDay } from '../../date-utils';
import { displayLocale } from '../../locale';
import type { ApartmentPreliminaryScore, ChecklistItem } from '../../types';

export type BulkUrlStatus = 'queued' | 'parsing' | 'saving' | 'done' | 'failed';

/**
 * Where the rent sits in the household's range, as a status dot (H2: a dot,
 * not the retired coloured rail). Low third success, middle warning, top
 * third danger. Mirrors web's apartment-card.tsx.
 */
export function rentTone(rent: number, min: number, max: number): { dot: string; label: string } {
  const t = min >= max ? 0 : Math.max(0, Math.min(1, (rent - min) / (max - min)));
  if (t < 1 / 3) return { dot: 'bg-success', label: 'Low in your rent range' };
  if (t < 2 / 3) return { dot: 'bg-warning', label: 'Mid rent range' };
  return { dot: 'bg-destructive', label: 'High in your rent range' };
}

/** H6: a booking day as a fragment: "tomorrow", "Tuesday", "Oct 25". */
export function bookingDay(dateStr: string): string {
  const d = new Date(dateStr);
  const rel = formatRelativeDay(d);
  if (rel === 'Today' || rel === 'Tomorrow') return rel.toLowerCase();
  if (!rel.includes(',')) return rel;
  return d.toLocaleDateString(displayLocale(), { month: 'short', day: 'numeric' });
}

export type ApartmentSort = 'newest' | 'prelim' | 'score' | 'rent-asc' | 'rent-desc';

export const APARTMENT_SORT_OPTIONS: { value: ApartmentSort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'prelim', label: 'Prelim score' },
  { value: 'score', label: 'Checklist score' },
  { value: 'rent-asc', label: 'Rent (low → high)' },
  { value: 'rent-desc', label: 'Rent (high → low)' },
];

export interface ApartmentPickerProps {
  value: string | null;
  onChange: (apartmentId: string | null) => void;
  suggestedId?: string | null;
}

export function fuzzyMatchApartment(
  location: string,
  apartments: { id: string; address: string; suburb: string | null }[]
): string | null {
  if (!location.trim()) return null;
  const loc = location.toLowerCase();

  let bestId: string | null = null;
  let bestScore = 0;

  for (const apt of apartments) {
    const addr = apt.address.toLowerCase();
    const suburb = (apt.suburb || '').toLowerCase();
    const full = `${addr} ${suburb}`;

    if (loc.includes(addr) || addr.includes(loc)) {
      return apt.id;
    }

    const locWords = loc.split(/[\s,]+/).filter((w) => w.length > 2);
    const matchCount = locWords.filter((w) => full.includes(w)).length;
    const score = locWords.length > 0 ? matchCount / locWords.length : 0;

    if (score > bestScore && score >= 0.4) {
      bestScore = score;
      bestId = apt.id;
    }
  }

  return bestId;
}

export type ApartmentQuickFilter = 'all' | 'has-appointment' | 'to-book' | 'viewed' | 'needs-score' | 'skipped' | 'rebook';

export interface PhotoGalleryProps {
  apartmentId: string;
}

export interface PreliminaryScorePillProps {
  averageScore: number;
  count: number;
  /** On a listing photo: a theme-ground glass chip so the tint stays legible. */
  overlay?: boolean;
}

export interface ScoreStarsProps {
  value: number | null;
  onChange: (score: number | null) => void;
  disabled?: boolean;
  max?: number;
}

export interface PreliminaryScoreInputProps {
  apartmentId: string;
  scores: ApartmentPreliminaryScore[];
}

export interface PreliminaryScoreDetailProps {
  apartmentId: string;
  scores: ApartmentPreliminaryScore[];
}

export interface ScoreBadgeProps {
  percentage: number;
  hasDealbreakers?: boolean;
  size?: 'sm' | 'md';
  overlay?: boolean;
}

export interface ChecklistScoringProps {
  apartmentId: string;
  /** The household's checklist. */
  items: ChecklistItem[];
}

/** How good a category's answers so far are, as its meter's fill. */
export const SCORING_FILL_CLASS = { success: 'bg-success', warning: 'bg-warning', destructive: 'bg-destructive' } as const;

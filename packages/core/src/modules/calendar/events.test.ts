import { describe, expect, it } from 'vitest';
import { eventDetailLabel, mapsDirectionsUrl, mapsSearchUrl, eventWhenText } from './events';
import { eventsSearchHits } from './slots';
import type { GroupEvent } from '../../types';

describe('eventDetailLabel', () => {
  it('shows the place when one was entered', () => {
    expect(eventDetailLabel({ location: 'Queen Victoria Market', category: 'social' })).toBe('Queen Victoria Market');
  });

  it('falls back to the category without a place', () => {
    expect(eventDetailLabel({ location: null, category: 'social' })).toBe('Social');
    expect(eventDetailLabel({ location: '   ', category: 'medical' })).toBe('Medical');
  });
});

describe('mapsSearchUrl', () => {
  it('encodes the place as a Maps search', () => {
    expect(mapsSearchUrl(' Queen Victoria Market ')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Queen%20Victoria%20Market'
    );
  });
});

describe('mapsDirectionsUrl', () => {
  it('heads for the place by the travel mode', () => {
    expect(mapsDirectionsUrl(' Queen Victoria Market ', 'walk')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Queen%20Victoria%20Market&travelmode=walking'
    );
  });
  it('leaves the mode to Maps without one', () => {
    expect(mapsDirectionsUrl('MCG', null)).toBe('https://www.google.com/maps/dir/?api=1&destination=MCG');
  });
});

describe('eventWhenText', () => {
  it('gives the day, and the time unless all day', () => {
    const starts_at = new Date(2026, 9, 28, 18, 30).toISOString();
    const day = new Date(starts_at).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
    expect(eventWhenText({ starts_at: new Date(2026, 9, 28).toISOString(), is_all_day: true })).toBe(day);
    expect(eventWhenText({ starts_at, is_all_day: false })).toBe(`${day}, 6:30pm`);
  });
});

describe('eventsSearchHits', () => {
  it('opens an all-day event on its own date, whoever made it', () => {
    // Midnight in Auckland, in UTC and in Honolulu.
    const hit = (starts_at: string) => eventsSearchHits([{ id: 'e', title: 'Christmas', starts_at, ends_at: null, is_all_day: true, deleted: false } as GroupEvent])[0].href;
    expect(hit('2026-12-24T11:00:00Z')).toBe('/calendar?date=2026-12-25');
    expect(hit('2026-12-25T00:00:00Z')).toBe('/calendar?date=2026-12-25');
    expect(hit('2026-12-25T10:00:00Z')).toBe('/calendar?date=2026-12-25');
  });
});

import { describe, expect, it } from 'vitest';
import type { ChecklistItem, Photo } from '../../types';
import { photosByRoom } from './use-photo-gallery';
import { scoringCategories } from './use-checklist-scoring';

const item = (id: string, order: number, category?: string) => ({ id, order, category }) as unknown as ChecklistItem;
const photo = (id: string, room?: string) => ({ id, room }) as unknown as Photo;

describe('scoringCategories', () => {
  it('groups in the household order and marks dealbreakers', () => {
    const list = scoringCategories([item('b', 2, 'Kitchen'), item('a', 1), item('c', 3, 'Kitchen')], { a: false, b: true }, ['a']);
    expect(list.map((c) => c.name)).toEqual(['General', 'Kitchen']);
    expect(list[0].rows[0]).toMatchObject({ answer: false, triggered: true });
    expect(list[0]).toMatchObject({ yes: 0, percent: 0, tone: 'destructive' });
    // One of two is a yes: the bar is half full, and the answers so far are all good.
    expect(list[1]).toMatchObject({ yes: 1, percent: 50, tone: 'success' });
    expect(list[1].rows[1].answer).toBeNull();
  });
});

describe('photosByRoom', () => {
  it('keeps rooms together, and names none when no photo has one', () => {
    const mixed = photosByRoom([photo('1', 'Kitchen'), photo('2'), photo('3', 'Kitchen')]);
    expect(mixed.ordered.map((p) => p.id)).toEqual(['1', '3', '2']);
    expect(mixed.showRooms).toBe(true);
    expect(photosByRoom([photo('1'), photo('2')]).showRooms).toBe(false);
  });
});

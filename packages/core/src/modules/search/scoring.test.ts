import { expect, it } from 'vitest';
import type { Apartment, ChecklistItem, ChecklistResponse } from '../../types';
import { calculateScore, scoreApartments } from './scoring';

const question = (id: string, patch: Partial<ChecklistItem> = {}) =>
  ({ id, weight: 5, is_dealbreaker: false, is_bonus: false, deleted: false, ...patch }) as ChecklistItem;

it('has no score while nothing answered counts', () => {
  const bonus = question('sauna', { is_bonus: true });
  expect(calculateScore([bonus], { sauna: false })).toBeNull();
  // The one question answered was deleted from the checklist.
  expect(calculateScore([bonus], { gone: true })).toBeNull();
  expect(calculateScore([bonus], {})).toBeNull();
});

it('a No that counts still scores 0%, and a dealbreaker does too', () => {
  expect(calculateScore([question('light')], { light: false })).toMatchObject({ percentage: 0, dealbreakers: [] });
  expect(calculateScore([question('pets', { is_dealbreaker: true })], { pets: false })).toMatchObject({ percentage: 0, dealbreakers: ['pets'] });
  expect(calculateScore([question('light'), question('sauna', { is_bonus: true })], { light: true, sauna: false })).toMatchObject({ percentage: 100 });
});

it('scores a listing with answers and leaves an unanswered one unscored', () => {
  const listing = (id: string) => ({ id, address: id }) as Apartment;
  const answer = (checklist_item_id: string, value: boolean) => ({ apartment_id: 'a', checklist_item_id, value }) as ChecklistResponse;
  const [a, b] = scoreApartments([listing('a'), listing('b')], [question('q1'), question('q2')], [answer('q1', true), answer('q2', false)]);
  expect(a.score?.percentage).toBe(50);
  expect(b.score).toBeNull();
});

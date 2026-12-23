// What the web and phone screens of Places share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import { PLACE_ROLE_LABEL, type RentStatus } from './places';

export const RENT_CHOICES: { value: RentStatus | 'missing'; label: string }[] = [
  { value: 'in', label: 'In' },
  { value: 'late', label: 'Late' },
  { value: 'missing', label: 'Not in' },
];

export const PLACE_ROLE_OPTIONS = (['we_are_paid', 'we_pay'] as const).map((value) => ({
  value,
  label: PLACE_ROLE_LABEL[value],
}));

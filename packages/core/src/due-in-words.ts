// How far off a day is, in words: a check's row, and a reminder that comes
// before the day it is about (feed.ts feedRowWhen).
import { daysBetweenISO } from './date-utils';
import { formatDate } from './locale';
import { isoDayParts } from './repeats';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "12 days late", "Today", "In 3 weeks", "March", "March 2028". */
export function dueInWords(dateISO: string, todayISO: string): string {
  const days = daysBetweenISO(todayISO, dateISO);
  if (days < 0) return -days < 60 ? `${plural(-days, 'day')} late` : `${plural(Math.floor(-days / 30), 'month')} late`;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 14) return `In ${days} days`;
  if (days < 56) return `In ${Math.round(days / 7)} weeks`;
  const [y, m, d] = isoDayParts(dateISO);
  // From eleven months on, a bare month could be this one.
  return formatDate(new Date(y, m - 1, d), days < 335 ? { month: 'long' } : { month: 'long', year: 'numeric' });
}

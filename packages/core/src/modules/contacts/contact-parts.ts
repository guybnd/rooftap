// What the web and phone screens of Contacts share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type { ContactEntityType } from './contacts';

export const CONTACT_ITEM_WORD: Record<ContactEntityType, string> = { household_task: 'to-do', insurance_policy: 'policy', place: 'place', car: 'car', health_check: 'check' };

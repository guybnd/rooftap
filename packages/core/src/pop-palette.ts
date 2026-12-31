// Pop's colours that name a thing, not a role: an event's category, a cost's
// category, a soft stat tile. They read the same by day and night (ink sits on
// all of them), so a new look keeps them unless it wants its own. Phone and
// web paint from this one list; the web gets it as CSS (apps/web lib/pop-css.ts).
import type { PopPair } from './pop-look';
import type { CostCategory } from './types';

/** Calendar event stickers by category (Guy's pick "event stickers", Dec 7). `calendar` is a Google event. */
export const POP_EVENT_FILL = {
  calendar: '#B5E2FF',
  general: '#D9DEFF',
  medical: '#FFBDC2',
  social: '#F6C7FF',
  household: '#ABF0D2',
  finance: '#FCEA7F',
  school: '#C9C2FF',
  travel: '#A8EEFF',
  work: '#FFD3A8',
} as const;

export function popEventFill(kind: string): string {
  return (POP_EVENT_FILL as Record<string, string>)[kind] ?? POP_EVENT_FILL.general;
}

/** Soft fills for a dashboard's stat tiles (Occasions, Guy's pick A, Dec 7). */
export const POP_SOFT_FILL = { cherry: '#FFBDC2', sun: '#FCEA7F', mint: '#ABF0D2', sky: '#B5E2FF' } as const;

/**
 * A list label's stroke when it says how urgent its list is: what to do now,
 * and what can wait (Health, Guy's pick, Dec 31). Other labels wear the page's.
 */
export const GROUP_LABEL_TONES = {
  now: { day: POP_SOFT_FILL.cherry, night: '#851958' },
  later: { day: POP_SOFT_FILL.sky, night: '#006071' },
} as const satisfies Record<string, PopPair>;
export type GroupLabelTone = keyof typeof GROUP_LABEL_TONES;

/** Each cost category's strong colour (blocks, chart columns, sticker chips). No brown, no amber. */
export const POP_COST_FILL: Record<CostCategory | 'rest', string> = {
  rent: '#4D8DFF',
  utilities: '#F7E64A',
  internet: '#29C9F0',
  insurance: '#9B7BFF',
  subscription: '#FF6FB5',
  grocery_estimate: '#8BD94A',
  moving: '#FF7A45',
  purchase: '#E05CF0',
  outing: '#4FB8FF',
  transport: '#6C74F5',
  health: '#2DD4B4',
  pets: '#3DD68C',
  family: '#FF8FA3',
  other: '#B4B9CC',
  income: '#2FBF5F',
  rest: '#6B6F80',
};

/** Good news and settled things (spending down, a gift bought, the swipe that finishes), and spending that went up. */
export const POP_GOOD_FILL = '#8EF0B4';
export const POP_UP_FILL = '#F7EC5C';
/** The swipe that removes, on both looks. */
export const POP_REMOVE_FILL = '#FF7FC0';

/** An hour with rain likely in the 12 hour ribbon. */
export const POP_RAIN_HOUR: PopPair = { day: '#BFE3FF', night: 'lavender' };
/** The outline of a rent month still to come: the ink by day, faint on a dark page. */
export const RENT_OPEN_LINE: PopPair = { day: 'ink', night: 'rgba(255,255,255,0.35)' };

/**
 * Pop meter status colours (audit pick meters A): the same in day and night.
 * fine = teal, low = yellow, over or expired = red. Progress meters keep the
 * page colour instead.
 */
export const POP_STATUS = { fine: '#14C2B0', low: '#F5EE22', over: '#FF4D5E' } as const;

/**
 * Pop person colours, in the order a household hands them out (Guy's pick,
 * Dec 7): mint, purple, pink, then yellow, then cyan. Neighbours contrast, so
 * the first two or three people never get close colours. All carry ink text.
 */
export const PERSON_COLOURS = ['#35F3B5', '#C09AFF', '#FF7FC0', '#F7ED6C', '#45DCFC'] as const;

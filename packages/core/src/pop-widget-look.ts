// The home screen widget's colours in a Pop look. The widget library knows no
// theme and no CSS, so every part takes its colour from this one palette. A
// dark look gets it all from its roles; the few widget colours the app itself
// does not have are the pairs below.
import { popColour, popPick, type PopLook, type PopPair } from './pop-look';
import { POP_PAGES, popBlockOpposite } from './pop-theme';

export interface PopWidgetPalette {
  look: PopLook;
  ground: string;
  /** A dark look's faint grid on the ground, or null. */
  grid: string | null;
  ink: string;
  /** The widget's own hard shadow and the feed card's. */
  shadow: string;
  text: string;
  sub: string;
  /** The marker stroke under the lede number, or the number itself on a dark look. */
  marker: string;
  numberText: string;
  /** Small icons and words on the bright stickers: black on every look. */
  mark: string;
  weather: string;
  meterLine: string;
  meterHatch: string;
  meterFill: string;
  add: string;
  dayLabel: string;
  dayLabelText: string;
  list: string;
  listText: string;
  listSub: string;
  divider: string;
  overdue: string;
  toBuy: string;
  budget: string;
}

const HOME = POP_PAGES.coral;
const OWN = {
  weather: { day: '#FFD6DB', night: 'cyan' },
  dayLabel: { day: HOME.accent, night: '#6A2EC4' },
  overdue: { day: '#D21F3C', night: 'lemon' },
  toBuy: { day: '#A9F0C4', night: 'mint' },
  budget: { day: '#FFF275', night: 'lemon' },
} as const satisfies Record<string, PopPair>;

/** A grid colour without its opacity: the widget draws the lines at its own. */
function solid(rgba: string): string {
  const [r, g, b] = (rgba.match(/[\d.]+/g) ?? []).map(Number);
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function popWidgetPalette(look: PopLook): PopWidgetPalette {
  // One dark ground for every page, so its accents are the look's own; a light one wears Home's page colours.
  const accents = look.blocks
    ? { shadow: look.glow, marker: look.blocks[look.fixed.hero], meterFill: look.blocks[look.fixed.accent], add: look.blocks[look.fixed.accent] }
    : { shadow: HOME.page, marker: HOME.accent, meterFill: HOME.page, add: HOME.page };
  return {
    look,
    ...accents,
    ground: look.ground ?? '#F1FAF7',
    grid: look.grid ? solid(look.grid) : null,
    ink: look.ink,
    text: look.text,
    sub: look.textSoft,
    numberText: look.ink,
    mark: look.black,
    weather: popPick(look, OWN.weather),
    meterLine: look.line,
    meterHatch: look.text,
    dayLabel: popPick(look, OWN.dayLabel),
    dayLabelText: look.text,
    list: look.panel,
    listText: look.text,
    listSub: look.textSoft,
    divider: look.rule,
    overdue: popPick(look, OWN.overdue),
    toBuy: popPick(look, OWN.toBuy),
    budget: popPick(look, OWN.budget),
  };
}

/**
 * A small sticker's hard shadow: ink on a light ground. Ink vanishes on a dark
 * one, so a sticker there drops a block in the opposite colour, as tiles do.
 */
export function popWidgetDrop(fill: string, palette: PopWidgetPalette): string {
  return popBlockOpposite(fill, palette.look);
}

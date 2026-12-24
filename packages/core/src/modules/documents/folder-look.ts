// HOUP-1127: how a Documents folder looks: its picture, its colour and the
// drawing both apps make from them.
//
// - A folder with no choice of its own is automatic: `autoFolderLook` reads its
//   name ("Rego and car" is a pink car, "Vet bills" a lime paw).
// - Someone can choose the picture, the colour, or both. The choice is stored
//   by name (`document_folders.icon` and `.color`). A name this app does not
//   know, from a newer app, reads as automatic.
// - `tilePaint` gives the colours for the theme on screen, and
//   `folderPictureShapes` the drawing. The numbers come from the pick page
//   (Guy's picks look C and icon A, Dec 23 2026).

import { isTileColour, type TileColour, type TilePaint } from '../../tile-colours';
import type { DocumentFolder } from '../../types';
import { FOLDER_GLYPHS, type FolderIcon } from './folder-glyphs';

// ── Pictures ────────────────────────────────────────────────────────────────

/** The pictures the picker shows, seven across. The plain folder is what a name that says nothing gets. */
export const FOLDER_ICONS = [
  'car', 'home', 'id', 'receipt', 'food', 'tax', 'insurance',
  'warranty', 'travel', 'health', 'baby', 'pet', 'school', 'work',
  'tools', 'money', 'gift', 'photo', 'garden', 'furniture', 'key',
] as const satisfies readonly FolderIcon[];

/** What a screen reader calls each picture. */
export const FOLDER_ICON_LABELS: Readonly<Record<FolderIcon, string>> = {
  folder: 'Folder', car: 'Car', home: 'Home', id: 'ID card', receipt: 'Receipt', food: 'Food', tax: 'Tax',
  insurance: 'Insurance', warranty: 'Warranty', travel: 'Travel', health: 'Health', baby: 'Baby', pet: 'Pet',
  school: 'School', work: 'Work', tools: 'Tools', money: 'Money', gift: 'Gift', photo: 'Photos', garden: 'Garden',
  furniture: 'Furniture', key: 'Key', kitchen: 'Kitchen', tv: 'TV', music: 'Music', sport: 'Sport', power: 'Power',
  water: 'Water', book: 'Book', lock: 'Lock',
};

/** The set that the picker shows (ui and web `IconPicker`). */
export const FOLDER_PICTURES = FOLDER_ICONS.map((id) => ({ id, label: FOLDER_ICON_LABELS[id] }));

export interface FolderFace {
  icon: FolderIcon;
  colour: TileColour;
}

const PLAIN: FolderFace = { icon: 'folder', colour: 'cyan' };

/**
 * Words in a folder's name and the face they give it. The first rule that
 * matches wins, so a word that says what the papers are about ("vet") comes
 * before one that says what kind of paper it is ("bill"), and "home" comes
 * after the things people keep a home folder for. A word matches whole, with
 * or without a plural (s, ies), and accents don't count; `*` at its end
 * matches any ending. A word that means two things ("visa", "registration",
 * "power") has its clearer partner in a rule before it, so
 * "power of attorney" is work and "birth registration" is ID.
 */
const RULES: ReadonlyArray<readonly [FolderIcon, TileColour, string]> = [
  ['work', 'grey', 'attorney will wills probate legal lawyer business'],
  ['money', 'mint', 'credit debit'],
  ['car', 'pink', 'car rego vehicle motorbike motorcycle parking toll garage'],
  ['pet', 'lime', 'dog cat pet vet puppy kitten'],
  ['baby', 'pink', 'baby newborn daycare childcare'],
  ['tax', 'lemon', 'tax taxes ato payg irs hmrc'],
  ['insurance', 'cyan', 'insur* policies'],
  ['warranty', 'mint', 'warrant* guarantee'],
  ['id', 'cyan', 'id identity identification passport licence license visa citizenship birth marriage'],
  ['travel', 'blue', 'travel* trip flight holiday vacation itinerary japan italy bali'],
  ['health', 'red', 'health* medic* doctor dental dentist hospital prescription'],
  ['school', 'orange', 'school university uni college course class classes study kid kids'],
  ['car', 'pink', 'registration'],
  ['kitchen', 'lavender', 'kitchen appliance oven fridge dishwasher'],
  ['food', 'pink', 'recipe cook* food meal dinner'],
  ['power', 'lemon', 'power electric* energy gas internet utilit* solar'],
  ['water', 'cyan', 'water bathroom plumb*'],
  ['garden', 'mint', 'garden* plant yard'],
  ['furniture', 'lavender', 'furniture sofa ikea'],
  ['gift', 'pink', 'gift birthday wedding christmas'],
  ['tv', 'lavender', 'tv electronic* gadget tech computer laptop'],
  ['music', 'lemon', 'music band guitar piano'],
  ['sport', 'mint', 'gym sport fitness'],
  ['money', 'mint', 'bank* money loan mortgage superannuation pension'],
  ['work', 'grey', 'work job payslip contract office'],
  ['tools', 'lemon', 'manual repair* tool reno renovat*'],
  ['photo', 'cyan', 'photo picture'],
  ['book', 'cyan', 'book guide'],
  ['key', 'lemon', 'key lock access'],
  ['home', 'lavender', 'home house flat apartment rent rental lease bond'],
  ['receipt', 'mint', 'receipt invoice bill expense'],
];

interface Rule {
  face: FolderFace;
  words: ReadonlySet<string>;
  starts: readonly string[];
}

const PARSED: readonly Rule[] = RULES.map(([icon, colour, list]) => {
  const all = list.split(' ');
  return {
    face: { icon, colour },
    words: new Set(all.filter((w) => !w.endsWith('*'))),
    starts: all.filter((w) => w.endsWith('*')).map((w) => w.slice(0, -1)),
  };
});

/** A word and what it may be the plural of: "puppies" is also "puppy". */
function singulars(word: string): string[] {
  if (word.endsWith('ies')) return [word, word.slice(0, -1), `${word.slice(0, -3)}y`];
  return word.endsWith('s') ? [word, word.slice(0, -1)] : [word];
}

/** The picture and colour a folder's name gives it. */
export function autoFolderLook(name: string): FolderFace {
  // "Médical" reads as "medical": the accents come off as marks of their own.
  const words = name.toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').match(/\p{L}+/gu) ?? [];
  if (words.length === 0) return PLAIN;
  for (const rule of PARSED) {
    for (const word of words) {
      if (singulars(word).some((w) => rule.words.has(w))) return rule.face;
      if (rule.starts.some((s) => word.startsWith(s))) return rule.face;
    }
  }
  return PLAIN;
}

export function isFolderIcon(value: string | null | undefined): value is FolderIcon {
  return !!value && Object.prototype.hasOwnProperty.call(FOLDER_GLYPHS, value);
}

/** What someone chose for a folder; null is automatic. */
export interface FolderChoice {
  icon: FolderIcon | null;
  colour: TileColour | null;
}

/** A folder's face: what someone chose, and the name's own for the rest. */
export function folderFace(folder: Pick<DocumentFolder, 'name' | 'icon' | 'color'>): FolderFace {
  const icon = isFolderIcon(folder.icon) ? folder.icon : null;
  const colour = isTileColour(folder.color) ? folder.color : null;
  if (icon && colour) return { icon, colour };
  const auto = autoFolderLook(folder.name);
  return { icon: icon ?? auto.icon, colour: colour ?? auto.colour };
}

// ── The picker ──────────────────────────────────────────────────────────────

/** What the New folder and Icon and colour sheets hold while they are open. */
export interface FolderLookDraft extends FolderChoice {
  name: string;
  /** Its card shows the next file in it that expires (HOUP-1137). On unless someone turned it off. */
  showsExpiry: boolean;
}

export type FolderLookChange =
  | { type: 'name'; name: string }
  | { type: 'icon'; icon: FolderIcon }
  | { type: 'colour'; colour: TileColour }
  | { type: 'expiry'; on: boolean }
  | { type: 'automatic' };

/** A folder's stored look as the sheet opens it. A name this app does not know shows as automatic. */
export function folderLookDraft(folder: Pick<DocumentFolder, 'name' | 'icon' | 'color' | 'shows_expiry'>): FolderLookDraft {
  return {
    name: folder.name,
    icon: isFolderIcon(folder.icon) ? folder.icon : null,
    colour: isTileColour(folder.color) ? folder.color : null,
    showsExpiry: folder.shows_expiry !== false,
  };
}

/**
 * One tap or keystroke in the sheet. Only what was tapped is chosen: the rest
 * goes on following the name, so a colour picked before the name is typed
 * still gets the name's picture.
 */
export function changeFolderLook(draft: FolderLookDraft, change: FolderLookChange): FolderLookDraft {
  if (change.type === 'name') return { ...draft, name: change.name };
  if (change.type === 'expiry') return { ...draft, showsExpiry: change.on };
  if (change.type === 'automatic') return { ...draft, icon: null, colour: null };
  return change.type === 'icon' ? { ...draft, icon: change.icon } : { ...draft, colour: change.colour };
}

/**
 * What a Save in the sheet writes: only what the person changed since it
 * opened. A picture or colour from a newer app stays when they only rename.
 */
export function folderLookChanges(opened: FolderLookDraft, saved: FolderLookDraft): Partial<FolderLookDraft> {
  const changes: Partial<FolderLookDraft> = {};
  if (saved.name.trim() !== opened.name.trim()) changes.name = saved.name.trim();
  if (saved.icon !== opened.icon) changes.icon = saved.icon;
  if (saved.colour !== opened.colour) changes.colour = saved.colour;
  if (saved.showsExpiry !== opened.showsExpiry) changes.showsExpiry = saved.showsExpiry;
  return changes;
}

/** Whether the sheet's Automatic chip is on. */
export function isAutomaticLook(choice: FolderChoice): boolean {
  return !choice.icon && !choice.colour;
}

// ── The drawing ─────────────────────────────────────────────────────────────

/** The drawing's own size. A folder is always drawn at this shape. */
export const FOLDER_PICTURE = { width: 76, height: 62 } as const;

const BACK = 'M6 15q0-7 7-7h14q4 0 6 3l3 4h27q7 0 7 7v29q0 6-6 6H12q-6 0-6-6z';
const PAPER = 'M15 13h45q3 0 3 3v30H12V16q0-3 3-3z';
const FRONT = 'M3.4 29q-.6-7 6-7h57.2q6.6 0 6 7l-2.6 23q-.8 6.4-7 6.4H13q-6.2 0-7-6.4z';

export interface FolderShape {
  key: 'shade' | 'back' | 'paper' | 'front' | 'glyph';
  d: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  /** An SVG transform, for the parts drawn off their own grid. */
  transform?: string;
}
/** The part that tips open: files go in behind it. */
export const isFolderFront = (shape: FolderShape) => shape.key === 'front' || shape.key === 'glyph';

/**
 * A folder as shapes to draw in order in a 76 x 62 box. `size` is the drawn
 * width, which sets how heavy the lines and how large the picture are.
 */
export function folderPictureShapes(face: FolderFace, paint: TilePaint, opts: { filled: boolean; size: number }): FolderShape[] {
  // The tree's 32 px folder needs heavier outlines to read.
  const line = opts.size <= 34 ? 4 : 2.6;
  // The picture sits in the front, below the middle of the box, and takes more of a small folder.
  const [glyph, middle] = opts.size < 40 ? [28, 38.4] : opts.size < 60 ? [26.4, 39.7] : [25, 39.7];
  const scale = glyph / 24;
  const x = (FOLDER_PICTURE.width - glyph) / 2;
  const y = +(middle - glyph / 2).toFixed(2);
  const shapes: FolderShape[] = [
    { key: 'shade', d: BACK, fill: paint.drop, stroke: paint.ink, strokeWidth: line, transform: 'translate(3 4)' },
    { key: 'back', d: BACK, fill: paint.drop, stroke: paint.ink, strokeWidth: line },
  ];
  if (opts.filled) shapes.push({ key: 'paper', d: PAPER, fill: paint.paper, stroke: paint.ink, strokeWidth: opts.size <= 34 ? 4 : 2.2 });
  shapes.push(
    { key: 'front', d: FRONT, fill: paint.fill, stroke: paint.ink, strokeWidth: line },
    { key: 'glyph', d: FOLDER_GLYPHS[face.icon], fill: 'none', stroke: paint.ink, strokeWidth: 2.1, transform: `translate(${x} ${y}) scale(${+scale.toFixed(3)})` }
  );
  return shapes;
}

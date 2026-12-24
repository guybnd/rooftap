import { wcagContrast } from 'culori';
import { describe, expect, it } from 'vitest';
import { POP_LOOKS } from '../../pop-look';
import type { HueScheme } from '../../section-hues';
import {
  FOLDER_COLOURS,
  FOLDER_ICONS,
  FOLDER_ICON_LABELS,
  FOLDER_PICTURE,
  FOLDER_TONES,
  autoFolderLook,
  changeFolderLook,
  folderFace,
  folderLookChanges,
  folderLookDraft,
  folderPaint,
  folderPictureShapes,
  isAutomaticLook,
} from './folder-look';
import { FOLDER_GLYPHS } from './folder-glyphs';

describe('autoFolderLook', () => {
  it.each([
    ['Rego and car', 'car', 'pink'],
    ['Car insurance', 'car', 'pink'],
    ['Vet bills', 'pet', 'lime'],
    ['Dog food', 'pet', 'lime'],
    ['Trip to Japan', 'travel', 'blue'],
    ['Home insurance', 'insurance', 'cyan'],
    ['Home', 'home', 'lavender'],
    ['Home loan', 'money', 'mint'],
    ['IDs', 'id', 'cyan'],
    ['Kids passports', 'id', 'cyan'],
    ['Invoices', 'receipt', 'mint'],
    ['Tax receipts 2026', 'tax', 'lemon'],
    ['Recipes', 'food', 'pink'],
    ['Warranties', 'warranty', 'mint'],
    ['Medical', 'health', 'red'],
    ['Appliance manuals', 'kitchen', 'lavender'],
    ['WORK', 'work', 'grey'],
    ['School registration', 'school', 'orange'],
    ['Birth registration', 'id', 'cyan'],
    ['Business registration', 'work', 'grey'],
    ['Registration', 'car', 'pink'],
    ['Power of attorney', 'work', 'grey'],
    ['Power bills', 'power', 'lemon'],
    ['Visa', 'id', 'cyan'],
    ['Visa credit card', 'money', 'mint'],
    ['Phone contract', 'work', 'grey'],
    ['Plant nursery', 'garden', 'mint'],
    ['Puppies', 'pet', 'lime'],
    ['Itineraries', 'travel', 'blue'],
    ['Universities', 'school', 'orange'],
    ['Électricité', 'power', 'lemon'],
    ['Médical', 'health', 'red'],
  ])('%s is a %s folder in %s', (name, icon, colour) => {
    expect(autoFolderLook(name)).toEqual({ icon, colour });
  });

  it.each(['', '2026', 'Misc', 'Career', 'Carpet', 'Scar', 'Homework', 'Petra', 'Running costs', 'Privacy policy', 'Super important', 'ביטוח'])('"%s" says nothing, so it is the plain folder', (name) => {
    expect(autoFolderLook(name)).toEqual({ icon: 'folder', colour: 'cyan' });
  });
});

describe('folderFace', () => {
  it('uses what someone chose, and the name for the rest', () => {
    expect(folderFace({ name: 'Car' })).toEqual({ icon: 'car', colour: 'pink' });
    expect(folderFace({ name: 'Car', icon: null, color: 'mint' })).toEqual({ icon: 'car', colour: 'mint' });
    expect(folderFace({ name: 'Car', icon: 'key', color: 'grey' })).toEqual({ icon: 'key', colour: 'grey' });
  });

  it('reads a name from a newer app, or an object key, as automatic', () => {
    expect(folderFace({ name: 'Car', icon: 'hologram', color: 'plaid' })).toEqual({ icon: 'car', colour: 'pink' });
    expect(folderFace({ name: 'Car', icon: 'toString', color: 'constructor' })).toEqual({ icon: 'car', colour: 'pink' });
  });
});

describe('changeFolderLook', () => {
  const start = { name: '', icon: null, colour: null, showsExpiry: true };

  it('follows the name until someone chooses', () => {
    const typed = changeFolderLook(start, { type: 'name', name: 'Vet bills' });
    expect(isAutomaticLook(typed)).toBe(true);
    expect(folderFace({ name: typed.name, icon: typed.icon, color: typed.colour })).toEqual({ icon: 'pet', colour: 'lime' });
  });

  it('keeps what was chosen while the rest follows the name, in either order', () => {
    const colourFirst = changeFolderLook(changeFolderLook(start, { type: 'colour', colour: 'mint' }), { type: 'name', name: 'Car' });
    const nameFirst = changeFolderLook(changeFolderLook(start, { type: 'name', name: 'Car' }), { type: 'colour', colour: 'mint' });
    expect(colourFirst).toEqual(nameFirst);
    expect(folderFace({ name: colourFirst.name, icon: colourFirst.icon, color: colourFirst.colour })).toEqual({ icon: 'car', colour: 'mint' });
    expect(changeFolderLook(colourFirst, { type: 'automatic' })).toEqual({ name: 'Car', icon: null, colour: null, showsExpiry: true });
  });
});

describe('folderLookChanges', () => {
  it('writes only what changed, so a rename keeps a look from a newer app', () => {
    const opened = folderLookDraft({ name: 'Bota', icon: 'boat', color: 'mint' });
    expect(opened).toEqual({ name: 'Bota', icon: null, colour: 'mint', showsExpiry: true });
    expect(folderLookChanges(opened, { ...opened, name: 'Boat ' })).toEqual({ name: 'Boat' });
    expect(folderLookChanges(opened, { ...opened, icon: 'key', colour: null })).toEqual({ icon: 'key', colour: null });
    expect(folderLookChanges(opened, opened)).toEqual({});
  });
});

describe('the drawing', () => {
  it('has a glyph and a label for every picture in the picker', () => {
    expect(new Set(FOLDER_ICONS).size).toBe(21);
    for (const icon of FOLDER_ICONS) expect(FOLDER_GLYPHS[icon]).toMatch(/^M/);
    expect(Object.keys(FOLDER_ICON_LABELS).sort()).toEqual(Object.keys(FOLDER_GLYPHS).sort());
  });

  // Every part must start where it says, not where the part before it ended.
  it.each(Object.entries(FOLDER_GLYPHS))('%s has only absolute starts', (_icon, d) => {
    expect(d).toMatch(/^M/);
    expect(d).not.toContain('m');
  });

  it('leaves the paper out of an empty folder', () => {
    const paint = folderPaint('pink', { look: POP_LOOKS.night, scheme: 'dark' });
    const keys = (filled: boolean) => folderPictureShapes({ icon: 'car', colour: 'pink' }, paint, { filled, size: 76 }).map((s) => s.key);
    expect(keys(true)).toEqual(['shade', 'back', 'paper', 'front', 'glyph']);
    expect(keys(false)).toEqual(['shade', 'back', 'front', 'glyph']);
    expect(FOLDER_PICTURE).toEqual({ width: 76, height: 62 });
  });

  it.each(FOLDER_COLOURS)('%s carries ink text on both Pop looks and has its own fill', (colour) => {
    for (const look of [POP_LOOKS.day, POP_LOOKS.night]) {
      const paint = folderPaint(colour, { look, scheme: look.dark ? 'dark' : 'light' });
      expect(paint.fill).toMatch(/^#[0-9A-F]{6}$/i);
      expect(wcagContrast(paint.fill, paint.text!)).toBeGreaterThan(4.5);
      const others = FOLDER_COLOURS.filter((c) => c !== colour).map((c) => folderPaint(c, { look, scheme: 'dark' }).fill);
      expect(others).not.toContain(paint.fill);
    }
  });

  it.each(['light', 'dark', 'ink', 'graphite', 'sorbet-day', 'sorbet-night', 'lavender-day', 'lavender-night'] as const satisfies readonly HueScheme[])('draws from the shared hues where the theme has no Pop look (%s)', (scheme) => {
    for (const colour of FOLDER_COLOURS) {
      const paint = folderPaint(colour, { look: null, scheme });
      // Enough for a picture. Small text needs 4.5, so it wears the theme's own colour.
      expect(wcagContrast(paint.fill, paint.ink)).toBeGreaterThan(3);
      expect(paint.text).toBeNull();
    }
    expect(new Set(FOLDER_COLOURS.map((c) => FOLDER_TONES[c].hue)).size).toBe(10);
  });
});

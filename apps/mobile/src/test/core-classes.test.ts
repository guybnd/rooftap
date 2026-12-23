// The phone's stylesheet holds only the classes Tailwind finds in the files its
// config lists. The class tables the web shares live in packages/core (aisle
// colours, tones, label styles), so the config has to list core too: without
// it the grocery aisle dots and the aisle colour swatches drew blank.
import fs from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import { describe, expect, it } from 'vitest';
import { AISLE_COLOR, CUSTOM_AISLE_COLOR_KEYS, INSIGHT_TONE_CLASS, MICRO_LABEL_CLASS, PULSE_FILL_CLASS, getAisleColor } from '@homeup/core';

const APP = path.resolve(__dirname, '../..');
const customAisle = (color: string) => [{ id: '', group_id: '', name: 'Mine', color, sort_order: 0 }];

describe('the phone stylesheet', () => {
  it('holds the classes that core hands to the phone', async () => {
    const cwd = process.cwd();
    process.chdir(APP);
    try {
      const file = path.join(APP, 'src/global.css');
      const css = (await postcss([tailwind({ config: path.join(APP, 'tailwind.config.js') })]).process(fs.readFileSync(file, 'utf8'), { from: file })).css.replace(/\\/g, '');
      const wanted = [
        ...Object.values(AISLE_COLOR).flatMap((c) => [c.dot, c.fill]),
        ...CUSTOM_AISLE_COLOR_KEYS.flatMap((key) => [getAisleColor('Mine', customAisle(key)).dot, getAisleColor('Mine', customAisle(key)).fill]),
        ...Object.values(INSIGHT_TONE_CLASS),
        ...Object.values(PULSE_FILL_CLASS),
        ...MICRO_LABEL_CLASS.split(' '),
      ];
      expect(wanted.filter((c) => !css.includes(`.${c} {`) && !css.includes(`.${c}{`))).toEqual([]);
    } finally {
      process.chdir(cwd);
    }
  });
});

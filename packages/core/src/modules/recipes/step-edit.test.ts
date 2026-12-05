import { describe, expect, it } from 'vitest';
import type { RecipeStep } from '../../types';
import { detectTimers } from './steps';
import {
  hasAutoTimers,
  insertSteps,
  moveStep,
  newStep,
  nudgeTimerSeconds,
  removeStep,
  restoreStep,
  setStepText,
  setStepTimer,
  splitPastedMethod,
  splitStep,
  stepTextPieces,
  stepTimeMarks,
  toggleTimeMark,
} from './step-edit';

const cake: RecipeStep[] = [
  newStep('preheat oven to 180°C, grease 8 inch pan'),
  newStep('cook for 50 minutes, check for doneness from 40 minutes with toothpick'),
  newStep('let cool slightly before flipping cake'),
];

describe('timer names', () => {
  it('names each time after its own clause', () => {
    expect(detectTimers('cook for 50 minutes, check for doneness from 40 minutes')).toEqual([
      { label: 'Cook', seconds: 3000 },
      { label: 'Check', seconds: 2400 },
    ]);
  });
  it('names a time after the cooking word nearest before it', () => {
    expect(detectTimers('Brown the mince with the onion, then add the passata and simmer for 20 minutes.')).toEqual([
      { label: 'Simmer', seconds: 1200 },
    ]);
    expect(detectTimers('Top with the rest of the parmesan and bake at 180° for 40 minutes.')[0].label).toBe('Bake');
  });
  it('falls back to the step when a clause has no word', () => {
    expect(detectTimers('Bake. 20 minutes')).toEqual([{ label: 'Bake', seconds: 1200 }]);
  });
});

describe('setStepText', () => {
  it('finds timers again when the old ones came from the text', () => {
    const out = setStepText(cake, 1, 'cook for 45 minutes');
    expect(out[1].timers).toEqual([{ label: 'Cook', seconds: 2700 }]);
  });
  it('keeps timers someone set by hand', () => {
    const hand = setStepTimer(cake, 1, 0, { label: 'Bake', seconds: 600 });
    expect(hasAutoTimers(hand[1])).toBe(false);
    expect(setStepText(hand, 1, 'bake it')[1].timers).toEqual(hand[1].timers);
  });
  it('removes a step left empty', () => {
    expect(setStepText(cake, 0, '  ')).toHaveLength(2);
  });
});

describe('splitStep', () => {
  it('splits at the cursor into two steps', () => {
    const text = 'mix the dry ingredients, mix the wet ingredients';
    const out = splitStep([newStep(text)], 0, text, text.indexOf('mix the wet'));
    expect(out.map((s) => s.text)).toEqual(['mix the dry ingredients,', 'mix the wet ingredients']);
  });
  it('adds nothing for Return at the end', () => {
    const t = cake[2].text;
    expect(splitStep(cake, 2, t, t.length)).toHaveLength(3);
  });
});

describe('order and delete', () => {
  it('moves, removes and restores', () => {
    expect(moveStep(cake, 2, 0).map((s) => s.text[0])).toEqual(['l', 'p', 'c']);
    const gone = removeStep(cake, 1);
    expect(restoreStep(gone, 1, cake[1])).toEqual(cake);
    expect(insertSteps(cake, 99, ['serve', ' '])).toHaveLength(4);
  });
});

describe('splitPastedMethod', () => {
  it('takes numbering, bullets and headings off', () => {
    expect(splitPastedMethod('Method\n1. Boil the potatoes for 15 minutes.\n\nStep 2: Drain.\n- Serve')).toEqual([
      'Boil the potatoes for 15 minutes.',
      'Drain.',
      'Serve',
    ]);
  });
  it('splits one line numbered inline', () => {
    expect(splitPastedMethod('1. Boil. 2. Drain. 3. Serve.')).toEqual(['Boil.', 'Drain.', 'Serve.']);
  });
  it('keeps a single plain line whole', () => {
    expect(splitPastedMethod('Boil 2 minutes then drain')).toEqual(['Boil 2 minutes then drain']);
  });
});

describe('times in the text', () => {
  it('marks which times are timers and toggles them', () => {
    const marks = stepTimeMarks(cake[1]);
    expect(marks.map((m) => m.timerIndex)).toEqual([0, 1]);
    const off = toggleTimeMark(cake, 1, marks[1]);
    expect(off[1].timers).toEqual([{ label: 'Cook', seconds: 3000 }]);
    const back = toggleTimeMark(off, 1, stepTimeMarks(off[1])[1]);
    expect(back[1].timers).toEqual([{ label: 'Cook', seconds: 3000 }, { label: 'Check', seconds: 2400 }]);
  });
  it('cuts the text into plain and marked pieces', () => {
    const pieces = stepTextPieces(cake[1]);
    expect(pieces.map((p) => p.text).join('')).toBe(cake[1].text);
    expect(pieces.filter((p) => p.mark).map((p) => p.text)).toEqual(['50 minutes', '40 minutes']);
  });
});

describe('timers', () => {
  it('adds, changes and removes', () => {
    const added = setStepTimer(cake, 2, 5, { label: ' Rest ', seconds: 600 });
    expect(added[2].timers).toEqual([{ label: 'Rest', seconds: 600 }]);
    expect(setStepTimer(added, 2, 0, null)[2].timers).toEqual([]);
  });
  it('nudges by sensible amounts', () => {
    expect(nudgeTimerSeconds(40 * 60, 1)).toBe(45 * 60);
    expect(nudgeTimerSeconds(40 * 60, -1)).toBe(35 * 60);
    expect(nudgeTimerSeconds(9 * 60, 1)).toBe(10 * 60);
    expect(nudgeTimerSeconds(10 * 60, -1)).toBe(9 * 60);
    expect(nudgeTimerSeconds(60 * 60, 1)).toBe(75 * 60);
    expect(nudgeTimerSeconds(60, -1)).toBe(60);
  });
});

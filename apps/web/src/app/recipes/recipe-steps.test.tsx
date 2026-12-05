// @vitest-environment jsdom
// Editing steps on the recipe's Steps tab. A recipe saved with ingredients
// only must still show where its steps go, and every edit must reach save.
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newStep, useStepEditor, type RecipeStep } from '@homeup/core';
import { RecipeSteps } from './recipe-steps';

let saved: RecipeStep[][] = [];
const undo = vi.fn();

function Harness({ initial, cooking }: { initial: RecipeStep[]; cooking?: boolean }) {
  const [steps, setSteps] = useState(initial);
  const editor = useStepEditor(
    steps,
    (next) => {
      saved.push(next);
      setSteps(next);
    },
    { undo },
  );
  return <RecipeSteps steps={steps} ingredients={[]} editor={editor} cooking={cooking} />;
}

function button(container: HTMLElement, text: string): HTMLButtonElement {
  const b = [...container.querySelectorAll('button')].find((x) => x.textContent?.includes(text));
  if (!b) throw new Error(`no button "${text}"`);
  return b as HTMLButtonElement;
}

function type(el: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('RecipeSteps editing', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    saved = [];
    undo.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('shows the empty Steps card with Add a step and Paste steps', () => {
    act(() => root.render(<Harness initial={[]} />));
    expect(container.textContent).toContain('No steps yet');
    button(container, 'Add a step');
    button(container, 'Paste steps');
  });

  it('adds steps one after another with Return', () => {
    act(() => root.render(<Harness initial={[]} />));
    act(() => button(container, 'Add a step').click());
    const field = container.querySelector('textarea')!;
    act(() => type(field, 'Boil the potatoes for 15 minutes'));
    act(() => {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(saved.at(-1)!.map((s) => s.text)).toEqual(['Boil the potatoes for 15 minutes']);
    expect(saved.at(-1)![0].timers).toEqual([{ label: 'Boil', seconds: 900 }]);
    // The next step's field is open.
    expect(container.querySelector('textarea')!.value).toBe('');
  });

  it('carries on into a new step with Return at the end of the last step', () => {
    act(() => root.render(<Harness initial={[newStep('Boil'), newStep('Drain')]} />));
    const rows = container.querySelectorAll('li div[class*="cursor-text"]');
    act(() => (rows[1] as HTMLElement).click());
    const field = container.querySelector('textarea')!;
    act(() => type(field, 'Drain well'));
    field.setSelectionRange(10, 10);
    act(() => {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(saved.at(-1)!.map((s) => s.text)).toEqual(['Boil', 'Drain well']);
    expect(container.querySelector('textarea')!.value).toBe('');
  });

  it('pastes a whole method as steps, with Undo', () => {
    act(() => root.render(<Harness initial={[]} />));
    act(() => button(container, 'Paste steps').click());
    act(() => type(container.querySelector('textarea')!, '1. Boil.\n2. Drain.\n3. Serve.'));
    act(() => button(container, 'Add 3 steps').click());
    expect(saved.at(-1)!.map((s) => s.text)).toEqual(['Boil.', 'Drain.', 'Serve.']);
    expect(undo).toHaveBeenCalledWith('3 steps added', expect.any(Function));
  });

  it('opens a step on tap, and deletes it with Undo', () => {
    act(() => root.render(<Harness initial={[newStep('Boil'), newStep('Drain')]} />));
    act(() => (container.querySelector('li div[class*="cursor-text"]') as HTMLElement).click());
    expect(container.querySelector('textarea')!.value).toBe('Boil');
    act(() => button(container, 'Delete').click());
    expect(saved.at(-1)!.map((s) => s.text)).toEqual(['Drain']);
    expect(undo).toHaveBeenCalledWith('Step 1 deleted', expect.any(Function));
  });

  it('turns a time in the text into a timer and back', () => {
    act(() => root.render(<Harness initial={[newStep('cook for 50 minutes, check from 40 minutes')]} />));
    act(() => button(container, '40 minutes').click());
    expect(saved.at(-1)![0].timers).toEqual([{ label: 'Cook', seconds: 3000 }]);
    act(() => button(container, '40 minutes').click());
    expect(saved.at(-1)![0].timers).toHaveLength(2);
  });

  it('does not open a step on tap while cooking', () => {
    act(() => root.render(<Harness initial={[newStep('Boil')]} cooking />));
    act(() => (container.querySelector('li p') as HTMLElement).click());
    expect(container.querySelector('textarea')).toBeNull();
    act(() => (container.querySelector('button[aria-label="Edit step 1"]') as HTMLElement).click());
    expect(container.querySelector('textarea')).not.toBeNull();
  });
});

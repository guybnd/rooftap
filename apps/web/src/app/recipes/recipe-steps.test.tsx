// @vitest-environment jsdom
// A recipe saved with ingredients only must still show its Steps section and
// a way to add them. Before, an empty recipe hid the section and every cook
// button, so a tester took Recipes for a shopping list.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecipeSteps } from './recipe-steps';

describe('RecipeSteps with no steps', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('shows the Steps heading and an Add steps button that opens the editor', () => {
    const onAddSteps = vi.fn();
    act(() => root.render(<RecipeSteps steps={[]} ingredients={[]} onAddSteps={onAddSteps} />));
    expect(container.textContent).toContain('Steps');
    expect(container.textContent).toContain('No steps yet');
    const button = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('Add steps'));
    expect(button).toBeTruthy();
    act(() => button!.click());
    expect(onAddSteps).toHaveBeenCalledOnce();
  });
});

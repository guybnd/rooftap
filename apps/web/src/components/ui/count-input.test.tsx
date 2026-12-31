// @vitest-environment jsdom
// A cleared number field stays empty until something is typed: it used to snap
// back to "1", so typing 6 saved "every 16 years".
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { CountInput } from './count-input';

let box: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

function Form() {
  const [n, setN] = useState(1);
  return (
    <>
      <CountInput value={n} onChangeText={(t) => setN(Math.max(1, Number(t) || 1))} />
      <output>{n}</output>
    </>
  );
}

it('can be cleared and typed over', () => {
  act(() => root.render(<Form />));
  const field = box.querySelector('input')!;
  const type = (value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  type('');
  expect(field.value).toBe('');
  type('6');
  expect([field.value, box.querySelector('output')!.textContent]).toEqual(['6', '6']);
  type('');
  act(() => {
    field.focus();
    field.blur();
  });
  expect(field.value).toBe('1');
});

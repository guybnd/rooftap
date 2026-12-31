// @vitest-environment jsdom
// The "Per serving" sheet: an estimate only fills it, and a number changed by
// hand makes the numbers the person's own.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Recipe, RecipeIngredient } from '../../types';
import { useRecipeNutrition } from './use-recipe-nutrition';

const says = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('../../app-toast', () => ({ appToast: says }));

const steak = { kcal: 640, protein_g: 46, carbs_g: 52, fat_g: 28 };
const lines = [{ name: 'steak', quantity: 2, unit: null }] as RecipeIngredient[];
const open = (recipe: Partial<Recipe> = {}, json = vi.fn(async (): Promise<unknown> => steak), on = true) => {
  const save = vi.fn();
  const view = renderHook(() =>
    useRecipeNutrition({ on, api: { fetch: vi.fn(), json } as never, recipe: { id: 'r', title: 'Steak', servings: 2, draft: false, ...recipe } as Recipe, ingredients: lines, save }),
  );
  return { ...view, save, json };
};

describe('useRecipeNutrition', () => {
  it('asks for an estimate only when pressed, and saves it only with Save', async () => {
    const { result, save, json } = open();
    expect(result.current).toMatchObject({ card: null, canAdd: true });
    act(() => result.current.openSheet());
    expect(json).not.toHaveBeenCalled();
    expect(result.current.sheet.canSave).toBe(false);
    await act(async () => result.current.sheet.estimate());
    expect(JSON.parse((json.mock.calls as unknown as [string, { body: string }][])[0][1].body)).toEqual({ title: 'Steak', servings: 2, ingredients: ['2 steak'] });
    expect(result.current.sheet.fields.map((f) => f.value)).toEqual(['640', '46', '52', '28']);
    expect(save).not.toHaveBeenCalled();
    act(() => result.current.sheet.submit());
    expect(save).toHaveBeenCalledWith({ nutrition: { ...steak, from: 'estimate', basis: expect.any(String) } });
    expect(result.current.sheet.open).toBe(false);
  });

  it('makes a changed number the person’s own', () => {
    const { result, save } = open({ nutrition: { ...steak, from: 'estimate', basis: 'x' } });
    act(() => result.current.openSheet());
    act(() => result.current.sheet.fields[0].onChangeText('70a0'));
    act(() => result.current.sheet.submit());
    expect(save).toHaveBeenCalledWith({ nutrition: { ...steak, kcal: 700, from: 'hand' } });
  });

  it('keeps an estimate as it was when nothing changed', () => {
    const nutrition = { ...steak, from: 'estimate' as const, basis: 'x' };
    const { result, save } = open({ nutrition });
    act(() => result.current.openSheet());
    act(() => result.current.sheet.submit());
    expect(save).not.toHaveBeenCalled();
    expect(result.current.sheet.open).toBe(false);
  });

  it('refuses a number over the limit and rounds a decimal', () => {
    const { result, save } = open({ nutrition: { ...steak, from: 'hand' } });
    act(() => result.current.openSheet());
    act(() => result.current.sheet.fields[2].onChangeText('600'));
    expect(result.current.sheet.fields[2].value).toBe('52');
    act(() => result.current.sheet.fields[1].onChangeText('4.5'));
    act(() => result.current.sheet.submit());
    expect(save).toHaveBeenCalledWith({ nutrition: { ...steak, protein_g: 5, from: 'hand' } });
  });

  it('drops an estimate that comes after the person typed or closed the sheet', async () => {
    let answer = (_: unknown) => {};
    const { result } = open({}, vi.fn(() => new Promise<unknown>((r) => (answer = r))));
    const values = () => result.current.sheet.fields.map((f) => f.value);
    act(() => result.current.openSheet());
    act(() => result.current.sheet.estimate());
    act(() => result.current.sheet.fields[0].onChangeText('700'));
    expect(result.current.sheet.estimating).toBe(false);
    await act(async () => answer(steak));
    expect(values()).toEqual(['700', '', '', '']);
    act(() => result.current.sheet.estimate());
    act(() => result.current.sheet.onClose());
    act(() => result.current.openSheet());
    await act(async () => answer(steak));
    expect(values()).toEqual(['', '', '', '']);
  });

  it('says so when no estimate came, and is not there on an older server', async () => {
    const { result } = open({}, vi.fn(async () => ({ kcal: 0 })));
    act(() => result.current.openSheet());
    await act(async () => result.current.sheet.estimate());
    expect(says.error).toHaveBeenCalled();
    expect(result.current.sheet.estimating).toBe(false);
    expect(open({ nutrition: { ...steak, from: 'hand' } }, undefined, false).result.current).toMatchObject({ card: null, canAdd: false });
  });
});

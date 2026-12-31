import { describe, expect, it } from 'vitest';
import type { RecipeIngredient } from '../../types';
import { cleanNutrition, ingredientLine, nutritionBasis, nutritionCard, nutritionFromSchema, typedAmount, type RecipeNutrition } from './nutrition';

const steak: RecipeNutrition = { kcal: 640, protein_g: 46, carbs_g: 52, fat_g: 28, from: 'estimate' };
const line = (name: string, quantity: number | null = null) => ({ name, quantity, unit: null }) as RecipeIngredient;

describe('a recipe\'s numbers', () => {
  it('shows what the picked mock shows', () => {
    expect(nutritionCard({ nutrition: steak, servings: 2 }, [])).toEqual({ title: 'Per serving', note: 'Estimate', chips: ['640 kcal', '46 g protein', '52 g carbs', '28 g fat'] });
    expect(nutritionCard({ nutrition: null, servings: 2 }, [])).toBeNull();
    expect(nutritionCard({ nutrition: { ...steak, fat_g: null, from: 'page' }, servings: 2 }, [])).toMatchObject({ note: 'From the recipe', chips: ['640 kcal', '46 g protein', '52 g carbs'] });
  });

  it('says that an estimate is older than the ingredients', () => {
    const before = [line('steak', 2), line('potatoes', 4)];
    const nutrition = { ...steak, basis: nutritionBasis(2, before) };
    expect(nutritionCard({ nutrition, servings: 2 }, [...before].reverse())?.note).toBe('Estimate');
    expect(nutritionCard({ nutrition, servings: 4 }, before)?.note).toBe('Estimate, before your changes');
    expect(nutritionCard({ nutrition, servings: 2 }, [...before, line('butter')])?.note).toBe('Estimate, before your changes');
    expect(nutritionCard({ nutrition: { ...nutrition, from: 'hand' }, servings: 4 }, before)?.note).toBe('Your numbers');
  });

  it('drops numbers that cannot be right', () => {
    expect(cleanNutrition({ kcal: 90000, protein_g: -1, carbs_g: 'x', fat_g: 12.6 })).toEqual({ kcal: null, protein_g: null, carbs_g: null, fat_g: 13, from: 'estimate' });
    expect(cleanNutrition({ kcal: 0 })).toBeNull();
    expect(cleanNutrition('640')).toBeNull();
  });

  it('reads the numbers a recipe page gives', () => {
    expect(nutritionFromSchema({ '@type': 'NutritionInformation', calories: '640 calories', proteinContent: '46 g', carbohydrateContent: '52.4 grams', fatContent: '28g' })).toEqual({ ...steak, from: 'page' });
    expect(nutritionFromSchema({ calories: '2,678 kJ' })).toMatchObject({ kcal: 640 });
    expect(nutritionFromSchema({ calories: '1,240 kcal', proteinContent: '900 mg' })).toMatchObject({ kcal: 1240, protein_g: 1 });
    for (const [calories, kcal] of [['1.240 kcal', 1240], ['1 240 kcal', 1240], ['2.678 kJ', 640], ['2678 kilojoules', 640], ['2678 kJ (640 kcal)', 640], ['640.5', 641], ['Energy (kJ): 2678', 640], ['kJ 2678 / kcal 640', 640], ['Calories: 640', 640], [640, 640]]) expect(nutritionFromSchema({ calories }), String(calories)).toMatchObject({ kcal });
    expect(nutritionFromSchema({ calories: 'Per 100 g: 250 kcal', fatContent: '9 g' })).toBeNull();
    expect(nutritionFromSchema({ calories: '0 kcal', proteinContent: '0 g', carbohydrateContent: '0 g', fatContent: '0 g' })).toBeNull();
    expect(nutritionFromSchema({ calories: '300', proteinContent: '300 milligrams' })).toMatchObject({ protein_g: 0 });
    expect(nutritionFromSchema({ calories: '300', fatContent: '4,5 g' })).toMatchObject({ fat_g: 5 });
    expect(nutritionFromSchema({ servingSize: '1 bowl' })).toBeNull();
    expect(nutritionFromSchema(undefined)).toBeNull();
  });

  it('takes what a person types', () => {
    expect(['46', '4.5', '4,', '4,5', ''].map((t) => typedAmount(t, 500))).toEqual(['46', '4.5', '4.', '4.5', '']);
    expect(['1,', '1,240', '1.240', '640.5', '70a0'].map((t) => typedAmount(t, 5000))).toEqual(['1', '1240', '1240', '640', '700']);
    expect([...'1,240'].reduce((field, key) => typedAmount(field + key, 5000) ?? field, '')).toBe('1240');
    expect(typedAmount('600', 500)).toBeNull();
  });

  it('gives a line its amount once', () => {
    const cups = { quantity: 2, unit: 'cups' };
    expect(['2 cups rice', '½ onion', 'rice', '1% milk'].map((name) => ingredientLine({ name, ...cups }))).toEqual(['2 cups rice', '2 cups ½ onion', '2 cups rice', '2 cups 1% milk']);
    expect(ingredientLine({ name: '1 ½ cups milk', quantity: 1.5, unit: 'cups' })).toBe('1 ½ cups milk');
    expect(ingredientLine({ name: '1/3 cup oil', quantity: 0.33, unit: 'cup' })).toBe('1/3 cup oil');
    expect(ingredientLine({ name: '2 steaks', quantity: null, unit: null })).toBe('2 steaks');
    expect(ingredientLine({ name: '00 flour', quantity: 500, unit: 'g' })).toBe('500 g 00 flour');
  });
});

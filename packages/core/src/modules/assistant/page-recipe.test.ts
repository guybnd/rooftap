import { describe, expect, it } from 'vitest';

import { isoMinutes, pageImage, pageLinks, pageRecipe, recipeCardHtml, splitNumbered } from './page-recipe';

const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

describe('pageRecipe', () => {
  it('reads a Recipe inside a JSON-LD @graph, with sections and times', () => {
    const html = `<html><head>${ld({ '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage', name: 'x' }, {
      '@type': 'Recipe',
      name: 'Chicken &amp; leek pie',
      recipeYield: ['4', '4 servings'],
      prepTime: 'PT20M',
      cookTime: 'PT1H5M',
      recipeCuisine: 'British, Comfort',
      author: { '@type': 'Person', name: 'Sam' },
      image: [{ '@type': 'ImageObject', url: 'https://cdn.example/pie.jpg' }],
      nutrition: { '@type': 'NutritionInformation', calories: '640 kcal', proteinContent: '46 g' },
      recipeIngredient: ['2 leeks, <b>sliced</b>', '500 g chicken thighs'],
      recipeInstructions: [
        { '@type': 'HowToSection', name: 'Filling', itemListElement: [{ '@type': 'HowToStep', text: 'Fry the leeks for 5 minutes.' }, { '@type': 'HowToStep', text: 'Add the chicken.' }] },
        { '@type': 'HowToSection', name: 'Pastry', itemListElement: [{ '@type': 'HowToStep', text: '1. Bake for 30 minutes.' }] },
      ],
    }] })}</head><body><p>A long story</p></body></html>`;
    expect(pageRecipe(html)).toEqual({
      title: 'Chicken & leek pie',
      description: null,
      ingredients: ['2 leeks, sliced', '500 g chicken thighs'],
      steps: ['Filling: Fry the leeks for 5 minutes.', 'Add the chicken.', 'Pastry: Bake for 30 minutes.'],
      servings: 4,
      prep_minutes: 20,
      cook_minutes: 65,
      total_minutes: null,
      cuisines: ['British', 'Comfort'],
      categories: [],
      author: 'Sam',
      image: 'https://cdn.example/pie.jpg',
      nutrition: { kcal: 640, protein_g: 46, carbs_g: null, fat_g: null },
    });
  });

  it('splits a method written as one numbered string', () => {
    const html = ld({ '@type': ['Recipe'], name: 'Bake', recipeIngredient: ['pasta'], recipeInstructions: [{ '@type': 'HowToStep', text: '1. Heat the oven. 2. Boil the pasta for 8 minutes.3. Bake it.' }] });
    expect(pageRecipe(html)?.steps).toEqual(['Heat the oven.', 'Boil the pasta for 8 minutes.', 'Bake it.']);
  });

  it('skips broken blocks and picks the fullest recipe', () => {
    const html = '<script type="application/ld+json">{ broken</script>' + ld([{ '@type': 'Recipe', name: 'Teaser', recipeIngredient: ['a'] }, { '@type': 'Recipe', name: 'Full', recipeIngredient: ['a', 'b'], recipeInstructions: 'Mix.\nServe.' }]);
    const r = pageRecipe(html);
    expect(r?.title).toBe('Full');
    expect(r?.steps).toEqual(['Mix.', 'Serve.']);
  });

  it('falls back to microdata', () => {
    const html = `<div itemscope itemtype="https://schema.org/Recipe"><h1 itemprop="name">Soup</h1><meta itemprop="cookTime" content="PT15M">
      <li itemprop="recipeIngredient">1 onion</li><li itemprop="recipeIngredient">1 L stock</li>
      <ol itemprop="recipeInstructions"><li>Chop the onion.</li><li>Simmer for 15 minutes.</li></ol></div>`;
    const r = pageRecipe(html);
    expect(r).toMatchObject({ title: 'Soup', ingredients: ['1 onion', '1 L stock'], steps: ['Chop the onion.', 'Simmer for 15 minutes.'], cook_minutes: 15 });
  });

  it('returns null for a page without recipe data', () => {
    expect(pageRecipe('<p>Just a blog post</p>' + ld({ '@type': 'Article', name: 'x' }))).toBeNull();
  });
});

describe('helpers', () => {
  it('reads ISO durations', () => {
    expect(isoMinutes('PT1H30M')).toBe(90);
    expect(isoMinutes('P0DT0H20M')).toBe(20);
    expect(isoMinutes('PT0S')).toBeNull();
    expect(isoMinutes('20 minutes')).toBeNull();
  });

  it('leaves a step with one or two numbers alone', () => {
    expect(splitNumbered('Add 2. Then stir.')).toEqual(['Add 2. Then stir.']);
  });

  it('finds the og:image', () => {
    expect(pageImage('<meta property="og:image" content="/img/a.jpg">', 'https://site.example/r/')).toBe('https://site.example/img/a.jpg');
    expect(pageImage('<meta name="description" content="x">', 'https://site.example/')).toBeNull();
  });

  it('finds a recipe card', () => {
    expect(recipeCardHtml('<p>story</p><div class="wprm-recipe-container x">card</div>')).toContain('card');
    expect(recipeCardHtml('<p>story</p>')).toBeNull();
  });
});

describe('pageLinks', () => {
  it('puts the article\'s recipe links first and drops menus, shares and the page itself', () => {
    const html = `<nav><a href="/recipes/">All recipes</a></nav>
      <article><h2><a href="/creamy-white-bean-pasta/">Creamy white bean pasta</a></h2>
      <a href="https://other.example/recipe/spicy-tofu-bowl">Spicy tofu bowl</a>
      <a href="#recipe">Jump to recipe</a><a href="https://www.pinterest.com/pin/1">Pin it</a>
      <a href="https://site.example/roundup/">This page</a><a href="/privacy/">Privacy policy</a></article>
      <footer><a href="/about/">About us</a></footer>`;
    expect(pageLinks(html, 'https://site.example/roundup/')).toEqual([
      { text: 'Spicy tofu bowl', url: 'https://other.example/recipe/spicy-tofu-bowl' },
      { text: 'Creamy white bean pasta', url: 'https://site.example/creamy-white-bean-pasta/' },
    ]);
  });
});

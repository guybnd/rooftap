import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configureStoreEnvironment } from '../../data/store-environment';
import { clearRecipePhotoUrls, recipePhotoPath, recipePhotoUrls, requestRecipePhotoUrl } from './photos';

function client() {
  const createSignedUrls = vi.fn(async (paths: string[]) => ({ data: paths.map((p) => ({ path: p, signedUrl: `https://s/${p}`, error: null })), error: null }));
  return { client: { storage: { from: () => ({ createSignedUrls }) } } as never, createSignedUrls };
}

beforeEach(() => {
  clearRecipePhotoUrls();
  configureStoreEnvironment({ randomUUID: () => 'abcdef12-0000-0000-0000-000000000000' } as never);
});

describe('recipe photos', () => {
  it('names a picture by household and recipe', () => {
    expect(recipePhotoPath('g1', 'r1', 'image/webp')).toBe('g1/r1-abcdef12.webp');
    expect(recipePhotoPath('g1', 'r1', 'image/heic')).toBe('g1/r1-abcdef12.jpg');
  });

  it('signs each picture once and reuses the link', async () => {
    const { client: c, createSignedUrls } = client();
    expect((await recipePhotoUrls(c, ['a', 'b'])).get('a')).toBe('https://s/a');
    await recipePhotoUrls(c, ['a', 'b']);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
  });

  it('batches the asks of rows that mount together', async () => {
    const { client: c, createSignedUrls } = client();
    const [a, b] = await Promise.all([requestRecipePhotoUrl(c, 'x'), requestRecipePhotoUrl(c, 'y')]);
    expect([a, b]).toEqual(['https://s/x', 'https://s/y']);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
  });
});

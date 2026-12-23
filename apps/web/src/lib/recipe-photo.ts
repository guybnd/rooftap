// "Scan a recipe": the web's half, a picked file made smaller and read. The
// parse and the draft are core's captureRecipe (modules/recipes/recipe-capture.ts).
import imageCompression from 'browser-image-compression';
import type { RecipePhoto } from '@homeup/core';
import { fileUploadInput } from '@/lib/documents';

const SMALLER = { maxSizeMB: 1, maxWidthOrHeight: 1920, useWebWorker: true };

function dataUrlOf(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** The same smaller copy goes to the parser and into Documents. */
export async function readRecipePhoto(file: File): Promise<RecipePhoto> {
  const smaller = await imageCompression(file, SMALLER);
  return { dataUrl: await dataUrlOf(smaller), filename: file.name, upload: fileUploadInput(smaller) };
}
